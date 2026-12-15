import { cookies } from "next/headers";
import { getSessionUser } from "@/lib/auth";
import { log } from "@/lib/data";
import {
  completeOAuth,
  verifyOAuthState,
  type OAuthProvider,
} from "@/lib/oauth";
import { isPlatformAvailable } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const STATE_COOKIE = "autocm_social_oauth_state";

function asProvider(value: string): OAuthProvider | null {
  return value === "facebook" || value === "linkedin" || value === "youtube" ? value : null;
}

function appUrl(path: string): URL {
  const base =
    process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/$/, "") ||
    "https://autocm-seven.vercel.app";
  return new URL(path, base);
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ provider: string }> },
) {
  const { provider: raw } = await params;
  const provider = asProvider(raw);
  if (!provider) return Response.redirect(appUrl("/app/accounts?error=provider"), 302);
  if (!isPlatformAvailable(provider)) {
    return Response.redirect(appUrl(`/app/accounts?error=coming_soon&provider=${provider}`), 302);
  }

  const url = new URL(request.url);
  const jar = await cookies();
  const expected = jar.get(STATE_COOKIE)?.value ?? "";
  jar.delete(STATE_COOKIE);

  const fail = (reason: string) =>
    Response.redirect(appUrl(`/app/accounts?error=${encodeURIComponent(reason)}&provider=${provider}`), 302);

  const user = await getSessionUser();
  if (!user) return Response.redirect(appUrl("/login"), 302);

  const errorParam = url.searchParams.get("error");
  if (errorParam) {
    await log(user.id, "account", `Connexion ${provider} refusée ou annulée (${errorParam}).`, "warn");
    return fail(errorParam === "access_denied" ? "denied" : "oauth");
  }

  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (!code || !state || !expected || state !== expected || !verifyOAuthState(state, provider, user.id)) {
    return fail("state");
  }

  const outcome = await completeOAuth(user.id, provider, code);
  if (!outcome.ok) return fail(outcome.error ?? "oauth");
  return Response.redirect(
    appUrl(`/app/accounts?connected=${encodeURIComponent(outcome.platforms.join(","))}`),
    302,
  );
}
