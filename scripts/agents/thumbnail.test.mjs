import test from "node:test";
import assert from "node:assert/strict";
import {
  contrastRatio,
  generateThumbnail,
  renderThumbnailSvg,
  shortThumbnailText,
  validateThumbnail,
} from "./thumbnail.mjs";

test("shortThumbnailText produit 4 mots maximum et 26 caractères maximum", () => {
  const text = shortThumbnailText({ title: "Pourquoi votre vidéo perd ses spectateurs au bout de dix secondes" });
  assert.ok(text.split(/\s+/).length <= 4);
  assert.ok(text.length <= 26);
  assert.equal(shortThumbnailText({ thumbnailText: "La vraie raison", title: "x" }), "LA VRAIE RAISON");
  assert.equal(shortThumbnailText({ title: "" }), "À VOIR");
});

test("contraste de la miniature supérieur à 4,5:1", () => {
  assert.ok(contrastRatio("#facc15", "#050b1a") >= 4.5);
  assert.ok(contrastRatio("#ffffff", "#000000") > 15);
  assert.ok(contrastRatio("#111111", "#222222") < 2);
});

test("generateThumbnail 16:9 et 9:16 sont valides et contiennent le texte", () => {
  for (const aspect of ["16:9", "9:16"]) {
    const thumb = generateThumbnail({ title: "Astuce montage", thumbnailText: "La vraie raison", aspect });
    assert.equal(thumb.ok, true, thumb.issues.join("; "));
    assert.equal(thumb.text, "LA VRAIE RAISON");
    assert.match(thumb.svg, /LA VRAIE/);
    assert.match(thumb.svg, /NOVA/);
    assert.ok(thumb.contrast >= 4.5);
    const dims = /width="(\d+)" height="(\d+)"/.exec(thumb.svg);
    if (aspect === "16:9") assert.deepEqual([Number(dims[1]), Number(dims[2])], [1280, 720]);
    if (aspect === "9:16") assert.deepEqual([Number(dims[1]), Number(dims[2])], [1080, 1920]);
  }
});

test("validateThumbnail rejette un texte trop long ou un SVG vide", () => {
  const valid = generateThumbnail({ title: "Test", thumbnailText: "Trois mots ici" });
  assert.equal(validateThumbnail({ svg: valid.svg, text: "UN DEUX TROIS QUATRE CINQ" }).ok, false);
  assert.equal(validateThumbnail({ svg: "", text: "OK" }).ok, false);
});

test("renderThumbnailSvg accepte une image de fond IA", () => {
  const svg = renderThumbnailSvg({
    text: "TEST FOND",
    aspect: "16:9",
    backgroundDataUrl: "data:image/png;base64,aGVsbG8=",
  });
  assert.match(svg, /<image href="data:image\/png;base64,aGVsbG8="/);
  assert.match(svg, /TEST FOND/);
});
