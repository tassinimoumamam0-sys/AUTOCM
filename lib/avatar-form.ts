import "server-only";
import { addAsset } from "./data";
import { bool } from "./util";

export type AvatarFormResult = {
  assetId: string | null | undefined;
  error?: "avatar_type" | "avatar_size";
};

/**
 * Lit le champ d'avatar d'un formulaire (fichier image et case « retirer »).
 * `undefined` = aucun changement, `null` = avatar retiré, sinon identifiant du nouvel asset.
 */
export async function avatarFromForm(formData: FormData, userId: string): Promise<AvatarFormResult> {
  if (bool(formData.get("clear_avatar")) === 1) return { assetId: null };
  const file = formData.get("avatar_file");
  if (!(file instanceof File) || file.size === 0) return { assetId: undefined };
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    return { assetId: undefined, error: "avatar_type" };
  }
  if (file.size > 2 * 1024 * 1024) return { assetId: undefined, error: "avatar_size" };
  const buffer = Buffer.from(await file.arrayBuffer());
  const assetId = await addAsset({
    userId,
    name: "Avatar",
    mime: file.type,
    dataUrl: `data:${file.type};base64,${buffer.toString("base64")}`,
  });
  return { assetId };
}
