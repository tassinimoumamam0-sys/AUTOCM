import test from "node:test";
import assert from "node:assert/strict";
import { resolveVideoSpec } from "./platform-rules.mjs";
import { allocateScenes, templateScript } from "./scriptwriter.mjs";
import {
  buildAssSubtitles,
  buildEditPlan,
  buildFinalFfmpegArgs,
  buildSceneClipArgs,
  formatAssTime,
  kenBurnsFilter,
  subtitleReadability,
} from "./editor.mjs";

const brand = { brand_name: "Nova Studio", activity: "conseils vidéo", language: "fr", tone: "amical", topics: "montage" };

function makeScript(durationSeconds, aspect = "9:16") {
  const spec = resolveVideoSpec({ platform: "youtube", durationSeconds, aspect });
  const scenesPlan = allocateScenes(spec.durationSeconds, { language: "fr" });
  const script = templateScript({ brand, spec, scenesPlan });
  return { spec, script };
}

test("formatAssTime formate les heures:minutes:secondes", () => {
  assert.equal(formatAssTime(0), "0:00:00.00");
  assert.equal(formatAssTime(65.5), "0:01:05.50");
  assert.equal(formatAssTime(3661.25), "1:01:01.25");
});

test("les sous-titres ASS sont lisibles pour chaque durée", () => {
  for (const duration of [15, 30, 60, 90, 300]) {
    const { spec, script } = makeScript(duration);
    const subtitle = buildAssSubtitles({ scenes: script.scenes, width: spec.width, height: spec.height, language: "fr" });
    assert.match(subtitle.ass, /\[V4\+ Styles\]/);
    assert.ok(subtitle.cues.length >= 2);
    assert.ok(subtitle.fontSize >= Math.min(spec.width, spec.height) * 0.045);
    const check = subtitleReadability(subtitle, { width: spec.width, height: spec.height });
    assert.equal(check.ok, true, `${duration}s : ${check.issues.slice(0, 3).join("; ")}`);
    for (const cue of subtitle.cues) {
      assert.ok(cue.end > cue.start);
      assert.ok(cue.start >= 0 && cue.end <= duration + 0.05);
      assert.ok(cue.lines.length <= 2);
    }
  }
});

test("Ken Burns alterne zoom avant, zoom arrière et panoramique", () => {
  const txt = ["zoom-in", "zoom-out", "pan-right"];
  for (let i = 0; i < 3; i += 1) {
    const kb = kenBurnsFilter({ width: 1080, height: 1920, fps: 30, duration: 5, index: i });
    assert.equal(kb.mode, txt[i]);
    assert.match(kb.filter, /zoompan=/);
    assert.match(kb.filter, /s=1080x1920/);
    assert.ok(kb.frames === 150);
  }
});

test("buildEditPlan calcule les décalages xfade et garde la durée exacte", () => {
  for (const duration of [15, 30, 60, 90]) {
    const { spec, script } = makeScript(duration);
    const plan = buildEditPlan({ scenes: script.scenes, spec });
    assert.equal(plan.targetDuration, duration);
    assert.equal(plan.clips.length, script.scenes.length);
    assert.equal(plan.videoConcat.xfadeOffsets.length, script.scenes.length - 1);
    for (let i = 1; i < plan.videoConcat.xfadeOffsets.length; i += 1) {
      assert.ok(plan.videoConcat.xfadeOffsets[i] > plan.videoConcat.xfadeOffsets[i - 1]);
    }
    const sumClips = plan.clips.reduce((s, c) => s + c.renderDuration, 0);
    const expected = duration + (script.scenes.length - 1) * plan.transitionSeconds;
    assert.ok(Math.abs(sumClips - expected) < 0.05, `clips ${sumClips} vs ${expected}`);
    const finalVideo = sumClips - (script.scenes.length - 1) * plan.transitionSeconds;
    assert.ok(Math.abs(finalVideo - duration) < 0.05);
    assert.equal(plan.subtitle.readability.ok, true, plan.subtitle.readability.issues.join("; "));
  }
});

test("buildSceneClipArgs et buildFinalFfmpegArgs produisent des commandes FFmpeg calées", () => {
  const { spec, script } = makeScript(30);
  const plan = buildEditPlan({ scenes: script.scenes, spec });
  const clipArgs = buildSceneClipArgs({
    imagePath: "scene-0.png",
    audioPath: "voice-0.wav",
    duration: plan.clips[0].renderDuration,
    width: spec.width,
    height: spec.height,
    fps: spec.fps,
    index: 0,
    outputPath: "clip-0.mp4",
  });
  assert.ok(clipArgs.includes("-t"));
  assert.ok(clipArgs.some((a) => String(a).includes("zoompan")));
  assert.equal(clipArgs[clipArgs.length - 1], "clip-0.mp4");

  const n = plan.clips.length;
  const finalArgs = buildFinalFfmpegArgs({
    plan,
    clipFiles: plan.clips.map((_, i) => `clip-${i}.mp4`),
    audioFiles: plan.clips.map((_, i) => `voice-${i}.wav`),
    subtitleFile: "subtitles.ass",
    outputPath: "final.mp4",
  });
  const joined = finalArgs.join(" ");
  assert.match(joined, /xfade=transition=fade/);
  assert.match(joined, /subtitles='subtitles\.ass'/);
  assert.match(joined, /concat=n=\d+:v=0:a=1/);
  assert.match(joined, /-t 30\.000/);
  assert.equal(finalArgs.filter((a) => a === "-i").length, n * 2);
  assert.equal(finalArgs[finalArgs.length - 1], "final.mp4");
});
