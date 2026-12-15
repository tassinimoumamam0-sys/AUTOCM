import { getAsset } from "@/lib/data";
import { verifyMediaSignature } from "@/lib/media";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Sert une image avec une URL signée temporaire.
 * Utilisé par Instagram (et d'autres API) pour télécharger le visuel sans session.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const url = new URL(request.url);
  const userId = url.searchParams.get("u") ?? "";
  const exp = url.searchParams.get("exp") ?? "";
  const sig = url.searchParams.get("sig") ?? "";
  if (!userId || !exp || !sig || !verifyMediaSignature(userId, id, exp, sig)) {
    return new Response("Unauthorized", { status: 401 });
  }
  const asset = await getAsset(userId, id);
  if (!asset) return new Response("Not found", { status: 404 });
  const match = /^data:([^;]+);base64,(.+)$/s.exec(asset.data_url);
  if (!match) return new Response("Invalid asset", { status: 422 });
  const buffer = Buffer.from(match[2], "base64");
  return new Response(new Uint8Array(buffer), {
    headers: {
      "Content-Type": asset.mime || match[1],
      "Cache-Control": "private, max-age=600",
      "Content-Length": String(buffer.byteLength),
    },
  });
}
