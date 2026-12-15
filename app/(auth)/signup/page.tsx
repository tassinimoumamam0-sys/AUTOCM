import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { signupAction } from "../actions";
import { AuthError, AuthShell, GoogleButton } from "@/components/auth-shell";
import { getSessionUser } from "@/lib/auth";
import { getSettings } from "@/lib/data";
import { getDict } from "@/lib/i18n";

export const metadata: Metadata = { title: "Créer un compte" };

export default async function SignupPage({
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
      title={t("auth.signup_title")}
      subtitle={t("auth.signup_sub")}
      footer={
        <span>
          {t("auth.have_account")}{" "}
          <Link href="/login" className="font-semibold text-indigo-600 hover:text-indigo-700">
            {t("auth.login_btn")}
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
      <form action={signupAction} className="space-y-4">
        <div>
          <label className="label" htmlFor="name">
            {t("auth.name")}
          </label>
          <input id="name" name="name" autoComplete="name" placeholder="Camille Martin" className="input" />
        </div>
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
            minLength={8}
            required
            autoComplete="new-password"
            placeholder="8 caractères minimum"
            className="input"
          />
        </div>
        <label className="flex items-start gap-3 text-xs leading-relaxed text-slate-500">
          <input type="checkbox" name="consent" required className="mt-0.5 h-4 w-4 rounded border-slate-300" />
          <span>
            J&apos;accepte les{" "}
            <Link href="/legal/terms" className="underline hover:text-slate-700">
              conditions d&apos;utilisation
            </Link>{" "}
            et la{" "}
            <Link href="/legal/privacy" className="underline hover:text-slate-700">
              politique de confidentialité
            </Link>
            .
          </span>
        </label>
        <button type="submit" className="btn-primary w-full">
          {t("auth.signup_btn")}
        </button>
      </form>
    </AuthShell>
  );
}
