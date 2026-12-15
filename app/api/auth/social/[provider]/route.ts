import { cookies } from "next/headers";
import { getSessionUser } from "@/lib/auth";
import {
  buildAuthUrl,
  createOAuthState,
  providerEnv,
  type OAuthProvider,
} from "@/lib/oauth";
import { isPlatformAvailable } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const STATE_COOKIE = "autocm_social_oauth_state";

function asProvider(value: string): OAuthProvider | null {
  return value === "facebook" || value === "linkedin" || value === "youtube" ? value : null;
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ provider: string }> },
) {
  const { provider: raw } = await params;
  const provider = asProvider(raw);
  const back = (query: string) =>
    Response.redirect(new URL(`/app/accounts?${query}`, process.env.NEXT_PUBLIC_APP_URL || "https://autocm-seven.vercel.app"), 302);

  if (!provider) return back("error=provider");
  if (!isPlatformAvailable(provider)) return back(`error=coming_soon&provider=${provider}`);
  const user = await getSessionUser();
  if (!user) return back("error=session");
  if (!providerEnv(provider).configured) return back(`error=config&provider=${provider}`);

  const state = createOAuthState(provider, user.id);
  const url = buildAuthUrl(provider, state);
  if (!url) return back(`error=config&provider=${provider}`);

  const jar = await cookies();
  jar.set(STATE_COOKIE, state, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 600,
  });
  return Response.redirect(url, 302);
}
