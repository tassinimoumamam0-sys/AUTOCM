import { runAgentTick } from "./agent";

/** Handler commun des routes cron : protégé par CRON_SECRET (en-tête Bearer). */
export async function handleCron(request: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) {
    return Response.json({ ok: false, error: "cron_secret_missing" }, { status: 503 });
  }
  const authorization = request.headers.get("authorization");
  if (authorization !== `Bearer ${secret}`) {
    return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }
  try {
    const result = await runAgentTick();
    return Response.json({ ok: true, ...result, at: new Date().toISOString() });
  } catch (error) {
    console.error("cron tick failed", error);
    return Response.json({ ok: false, error: "tick_failed" }, { status: 500 });
  }
}
