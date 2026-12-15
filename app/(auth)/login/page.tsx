import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { loginAction } from "../actions";
import { AuthError, AuthShell, GoogleButton } from "@/components/auth-shell";
import { getSessionUser } from "@/lib/auth";
import { getSettings } from "@/lib/data";
import { getDict } from "@/lib/i18n";

export const metadata: Metadata = { title: "Connexion" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  const current = await getSessionUser();
  if (current) {
    const settings = await getSettings(current.id);
    redirect(settings ? "/app" : "/onboarding");
  }
  const { t } = await getDict();

  return (
    <AuthShell
      title={t("auth.login_title")}
      subtitle={t("auth.login_sub")}
      footer={
        <span>
          {t("auth.no_account")}{" "}
          <Link href="/signup" className="font-semibold text-indigo-600 hover:text-indigo-700">
            {t("hero.cta")}
          </Link>
        </span>
      }
    >
      <AuthError error={error} />
      <GoogleButton label={t("auth.google")} />
      <div className="my-6 flex items-center gap-3 text-xs font-medium uppercase tracking-wider text-slate-400">
        <span className="h-px flex-1 bg-slate-200" />
        ou
        <span className="h-px flex-1 bg-slate-200" />
      </div>
      <form action={loginAction} className="space-y-4">
        <div>
          <label className="label" htmlFor="email">
            {t("auth.email")}
          </label>
          <input
            id="email"
            name="email"
            type="email"
            required
            autoComplete="email"
            placeholder="vous@exemple.com"
            className="input"
          />
        </div>
        <div>
          <label className="label" htmlFor="password">
            {t("auth.password")}
          </label>
          <input
            id="password"
            name="password"
            type="password"
            required
            autoComplete="current-password"
            placeholder="••••••••"
            className="input"
          />
        </div>
        <button type="submit" className="btn-primary w-full">
          {t("auth.login_btn")}
        </button>
      </form>
      <p className="mt-5 text-xs leading-relaxed text-slate-400">
        En continuant, vous acceptez nos{" "}
        <Link href="/legal/terms" className="underline hover:text-slate-600">
          conditions
        </Link>{" "}
        et notre{" "}
        <Link href="/legal/privacy" className="underline hover:text-slate-600">
          politique de confidentialité
        </Link>
        .
      </p>
    </AuthShell>
  );
}
