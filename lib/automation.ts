import "server-only";
import { q } from "./db";
import { getActiveAccounts, getSettings, getUserById, listSchedulableUsers, log } from "./data";
import { aiConfiguredForUser } from "./ai";
import { freshYouTubeToken } from "./social";
import { envValue } from "./env";
import type { Settings, SocialAccount, User } from "./types";
import {
  claimAgentJob,
  createAgentJob,
  finishAgentJob,
  getDueAgentJobs,
  requeueAgentJob,
} from "./queue";
import { isDryRun, previewVideoSpec } from "./agents-bridge";
import { nextAttemptAt } from "../scripts/agents/publisher.mjs";

const DISPATCH_COOLDOWN_MS = 5 * 3600_000;
const WORKFLOW_FILE = "auto-youtube.yml";

export type YouTubeDispatchResult = {
  dispatched: boolean;
  users: number;
  reason?: string;
  title?: string;
};

type Candidate = { user: User; settings: Settings; account: SocialAccount };

export function githubActionsConfigured(): boolean {
  return Boolean(
    envValue("GITHUB_ACTIONS_TOKEN") && envValue("GITHUB_OWNER") && envValue("GITHUB_REPO"),
  );
}

async function findCandidates(opts: {
  userId?: string;
  force?: boolean;
}): Promise<{ candidates: Candidate[]; skippedByCooldown: number; unreadableUsers: string[] }> {
  const sources = opts.userId
    ? await (async () => {
        const user = await getUserById(opts.userId!);
        const settings = await getSettings(opts.userId!);
        return user && settings ? [{ user, settings }] : [];
      })()
    : await listSchedulableUsers();

  const since = new Date(Date.now() - DISPATCH_COOLDOWN_MS).toISOString();
  const candidates: Candidate[] = [];
  const unreadableUsers: string[] = [];
  let skippedByCooldown = 0;

  for (const { user, settings } of sources) {
    if (settings.agent_paused === 1) continue;
    const accounts = await getActiveAccounts(user.id);
    const account = accounts.find((item) => item.platform === "youtube");
    if (!account) continue;
    if (!account.access_token && !account.refresh_token) {
      // Jeton stocké mais illisible (AUTH_SECRET modifié) : il faut reconnecter YouTube.
      const raw = await q<{ access_token: string | null; refresh_token: string | null }>(
        "SELECT access_token, refresh_token FROM social_accounts WHERE user_id = ? AND platform = 'youtube' LIMIT 1",
        [user.id],
      );
      if (raw[0] && (raw[0].access_token || raw[0].refresh_token)) unreadableUsers.push(user.id);
      continue;
    }
    if (!opts.force) {
      const rows = await q<{ n: number }>(
        "SELECT COUNT(*) AS n FROM activity_log WHERE user_id = ? AND type = 'youtube_dispatch' AND created_at >= ?",
        [user.id, since],
      );
      if ((rows[0]?.n ?? 0) > 0) {
        skippedByCooldown += 1;
        continue;
      }
    }
    candidates.push({ user, settings, account });
  }
  return { candidates, skippedByCooldown, unreadableUsers };
}

type DispatchOneOutcome = { ok: boolean; retryable: boolean; reason?: string; title?: string };

async function dispatchForCandidate(
  candidate: Candidate,
  job: { id?: string; attempts?: number } | null,
): Promise<DispatchOneOutcome> {
  const { user, settings, account } = candidate;
  const started = Date.now();

  if (!(await aiConfiguredForUser(user.id))) {
    await log(
      user.id,
      "youtube_generation_error",
      "Génération vidéo impossible : aucune clé Gemini n'est configurée. Ajoutez votre clé dans Réglages › Clés API.",
      "error",
    );
    return { ok: false, retryable: false, reason: "ai_not_configured" };
  }

  // Rafraîchit le jeton YouTube depuis Turso ; le workflow le récupérera via l'API.
  const accessToken = await freshYouTubeToken(account);
  if (!accessToken) {
    await log(
      user.id,
      "youtube_dispatch_error",
      "Jeton YouTube indisponible : reconnectez la chaîne YouTube.",
      "error",
    );
    return { ok: false, retryable: false, reason: "youtube_token" };
  }

  const spec = previewVideoSpec(settings);
  const dryRun = isDryRun(settings);
  const owner = envValue("GITHUB_OWNER");
  const repo = envValue("GITHUB_REPO");
  const ref = envValue("GITHUB_REF") || "main";
  const token = envValue("GITHUB_ACTIONS_TOKEN");

  try {
    const response = await fetch(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/actions/workflows/${WORKFLOW_FILE}/dispatches`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/vnd.github+json",
          "X-GitHub-Api-Version": "2022-11-28",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ref,
          inputs: {
            user_id: user.id,
            duration_seconds: String(spec.durationSeconds),
            aspect: spec.aspect,
            dry_run: dryRun ? "1" : "0",
            mode: settings.mode,
          },
        }),
        signal: AbortSignal.timeout(20_000),
        cache: "no-store",
      },
    );
    if (!response.ok) {
      const detail = (await response.text().catch(() => "")).slice(0, 300);
      console.error("github workflow dispatch failed", response.status, detail);
      const retryable = response.status === 429 || response.status >= 500;
      await log(
        user.id,
        "youtube_dispatch_error",
        `Déclenchement GitHub Actions impossible (${response.status})${retryable ? " : nouvelle tentative programmée." : ". Vérifiez GITHUB_ACTIONS_TOKEN, GITHUB_OWNER, GITHUB_REPO et GITHUB_REF."}`,
        "error",
      );
      return { ok: false, retryable, reason: `github_${response.status}` };
    }
    const payload = {
      duration_seconds: spec.durationSeconds,
      aspect: spec.aspect,
      dry_run: dryRun,
      mode: settings.mode,
      requested_at: new Date().toISOString(),
    };
    if (job?.id) {
      await finishAgentJob(job.id, { status: "sent", result: payload });
    } else {
      await createAgentJob({ userId: user.id, kind: "youtube_video", status: "sent", payload });
    }
    await log(
      user.id,
      "youtube_dispatch",
      `Vidéo YouTube programmée : ${spec.durationSeconds} s, format ${spec.aspect}${dryRun ? " (mode simulation)" : ""}, mode ${settings.mode === "auto" ? "automatique" : "validation (brouillon privé)"}. Les 9 agents (veille, scénario, visuels Nova, miniature, voix, montage, SEO, QA) s'exécutent dans GitHub Actions.`,
    );
    void started;
    return { ok: true, retryable: false, title: `${spec.durationSeconds} s` };
  } catch (error) {
    console.error("github workflow dispatch error", error);
    await log(
      user.id,
      "youtube_dispatch_error",
      "Déclenchement GitHub Actions impossible (erreur réseau) : nouvelle tentative programmée automatiquement.",
      "error",
    );
    return { ok: false, retryable: true, reason: "github_network" };
  }
}

/**
 * Déclenche le pipeline vidéo (workflow GitHub Actions `.github/workflows/auto-youtube.yml`).
 * Les 9 agents (veille RSS, scénario à durée exacte, visuels Nova, miniature, voix neuronale,
 * montage FFmpeg, SEO, QA anti-retrait) tournent dans le workflow. En cas d'échec réseau/5xx,
 * un job est mis en file d'attente et repris automatiquement (backoff 2/5/15 min, 3 tentatives).
 */
export async function dispatchYouTubeAutomation(
  opts: { userId?: string; force?: boolean } = {},
): Promise<YouTubeDispatchResult> {
  if (!githubActionsConfigured()) {
    return { dispatched: false, users: 0, reason: "github_not_configured" };
  }
  const { candidates, skippedByCooldown, unreadableUsers } = await findCandidates(opts);
  if (candidates.length === 0) {
    if (unreadableUsers.length > 0) {
      const since = new Date(Date.now() - DISPATCH_COOLDOWN_MS).toISOString();
      for (const userId of unreadableUsers) {
        const recent = await q<{ n: number }>(
          "SELECT COUNT(*) AS n FROM activity_log WHERE user_id = ? AND type = 'youtube_dispatch_error' AND created_at >= ?",
          [userId, since],
        );
        if ((recent[0]?.n ?? 0) === 0) {
          await log(
            userId,
            "youtube_dispatch_error",
            "Jeton YouTube illisible ou absent : reconnectez votre chaîne YouTube dans Mes comptes (le jeton enregistré ne peut plus être déchiffré).",
            "error",
          );
        }
      }
      return { dispatched: false, users: 0, reason: "youtube_token" };
    }
    return {
      dispatched: false,
      users: 0,
      reason: skippedByCooldown > 0 ? "cooldown" : "no_eligible_user",
    };
  }

  const outcomes = await Promise.all(
    candidates.map(async (candidate) => {
      const outcome = await dispatchForCandidate(candidate, null);
      if (!outcome.ok && outcome.retryable) {
        await createAgentJob({
          userId: candidate.user.id,
          kind: "youtube_video",
          status: "queued",
          attempts: 1,
          maxAttempts: 3,
          payload: { reason: outcome.reason || "dispatch_failed" },
          runAt: nextAttemptAt(1),
          error: outcome.reason || "dispatch_failed",
        });
      }
      return outcome;
    }),
  );
  const successes = outcomes.filter((o) => o.ok);
  const failure = outcomes.find((o) => !o.ok);
  return {
    dispatched: successes.length > 0,
    users: successes.length,
    title: successes[0]?.title,
    reason: successes.length > 0 ? undefined : (failure?.reason ?? "dispatch_failed"),
  };
}

/** Reprend les déclenchements en file d'attente (appelé à chaque tick cron). */
export async function retryQueuedJobs(): Promise<{ retried: number; sent: number }> {
  if (!githubActionsConfigured()) return { retried: 0, sent: 0 };
  const due = await getDueAgentJobs(new Date().toISOString(), 5);
  let retried = 0;
  let sent = 0;
  for (const job of due) {
    if (job.kind !== "youtube_video") continue;
    const claimed = await claimAgentJob(job.id);
    if (!claimed) continue;
    retried += 1;
    const user = await getUserById(job.user_id);
    const settings = await getSettings(job.user_id);
    const accounts = await getActiveAccounts(job.user_id);
    const account = accounts.find((item) => item.platform === "youtube");
    if (!user || !settings || !account) {
      await finishAgentJob(job.id, { status: "failed", error: "utilisateur, réglages ou chaîne YouTube indisponible" });
      continue;
    }
    const outcome = await dispatchForCandidate({ user, settings, account }, { id: job.id, attempts: job.attempts });
    if (outcome.ok) {
      sent += 1;
    } else if (outcome.retryable && job.attempts < job.max_attempts) {
      await requeueAgentJob(job.id, nextAttemptAt(job.attempts), outcome.reason || "dispatch_failed");
    } else {
      await finishAgentJob(job.id, { status: "failed", error: outcome.reason || "dispatch_failed" });
    }
  }
  return { retried, sent };
}
