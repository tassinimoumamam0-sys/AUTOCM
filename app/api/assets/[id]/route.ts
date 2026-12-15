import { getSessionUser } from "@/lib/auth";
import { getAsset } from "@/lib/data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await getSessionUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  const { id } = await params;
  const asset = await getAsset(user.id, id);
  if (!asset) return new Response("Not found", { status: 404 });
  const match = /^data:([^;]+);base64,(.+)$/s.exec(asset.data_url);
  if (!match) return new Response("Invalid asset", { status: 422 });
  const buffer = Buffer.from(match[2], "base64");
  return new Response(new Uint8Array(buffer), {
    headers: {
      "Content-Type": asset.mime || match[1],
      "Cache-Control": "private, max-age=3600",
      "Content-Length": String(buffer.byteLength),
    },
  });
}
