import { cookies } from "next/headers";
import { createSession, findOrCreateGoogleUser } from "@/lib/auth";
import { getSettings, log } from "@/lib/data";
import { envValue } from "@/lib/env";

export const runtime = "nodejs";

type GoogleProfile = { sub: string; email?: string; name?: string; email_verified?: boolean };

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const jar = await cookies();
  const expected = jar.get("autocm_oauth_state")?.value;
  jar.delete("autocm_oauth_state");

  const fail = (reason: string) => Response.redirect(new URL(`/login?error=${reason}`, request.url), 302);

  if (!code || !state || !expected || state !== expected) return fail("state");
  const clientId = envValue("GOOGLE_CLIENT_ID");
  // Tolère aussi l'ancien nom « Client_secret » présent dans Vercel.
  const clientSecret = envValue("GOOGLE_CLIENT_SECRET", "Client_secret");
  if (!clientId || !clientSecret) return fail("google");
  const origin = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") || url.origin;

  try {
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: `${origin}/api/auth/google/callback`,
        grant_type: "authorization_code",
      }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!tokenResponse.ok) return fail("google");
    const tokens = (await tokenResponse.json()) as { access_token?: string };
    if (!tokens.access_token) return fail("google");

    const profileResponse = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
      signal: AbortSignal.timeout(20_000),
    });
    if (!profileResponse.ok) return fail("google");
    const profile = (await profileResponse.json()) as GoogleProfile;
    if (!profile.email) return fail("google");

    const fresh = await findOrCreateGoogleUser(profile.sub, profile.email, profile.name ?? null);
    await createSession(fresh.id);
    await log(fresh.id, "account", "Connexion Google.");
    const settings = await getSettings(fresh.id);
    return Response.redirect(new URL(settings ? "/app" : "/onboarding", request.url), 302);
  } catch {
    return fail("google");
  }
}
