import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { getAccounts, getSettings } from "@/lib/data";
import { getDict } from "@/lib/i18n";
import { setLocaleAction } from "@/app/actions";
import { logoutAction } from "@/app/(auth)/actions";
import { PLATFORMS } from "@/lib/types";
import { Banner, PageHeader } from "@/components/bits";
import { Icon } from "@/components/icons";
import { deleteAccountAction, updateProfileAction } from "../actions";
import { formatDate } from "@/lib/util";

export const metadata: Metadata = { title: "Mon compte" };

const TIMEZONES = [
  "Europe/Paris",
  "Europe/London",
  "Europe/Brussels",
  "Europe/Zurich",
  "Europe/Lisbon",
  "Africa/Casablanca",
  "Africa/Dakar",
  "Africa/Abidjan",
  "America/Montreal",
  "America/New_York",
  "America/Los_Angeles",
  "Asia/Dubai",
];

export default async function ProfilePage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  const params = await searchParams;
  const user = await requireUser();
  const settings = await getSettings(user.id);
  const { locale, t } = await getDict();
  const accounts = await getAccounts(user.id);

  return (
    <div className="space-y-5">
      <PageHeader title={t("profile.title")} subtitle={t("profile.sub")} />
      {params.saved && <Banner tone="success">{t("common.saved")}</Banner>}
      {params.error === "confirm" && (
        <Banner tone="error">Tapez SUPPRIMER (ou DELETE en anglais) pour confirmer la suppression.</Banner>
      )}

      <section className="card">
        <h2 className="text-sm font-semibold text-slate-900">{t("profile.info")}</h2>
        <div className="mt-4 flex items-center gap-3">
          <span className="grid h-12 w-12 place-items-center rounded-full bg-indigo-500/10 text-sm font-bold text-indigo-600">
            {(user.name || user.email).slice(0, 2).toUpperCase()}
          </span>
          <div>
            <p className="text-sm font-semibold text-slate-900">{user.name || "Sans nom"}</p>
            <p className="text-xs text-slate-500">{user.email}</p>
          </div>
        </div>
        <div className="mt-4 grid gap-2 rounded-xl bg-slate-50 p-4 text-xs text-slate-600 sm:grid-cols-3">
          <p>
            Membre depuis
            <span className="mt-0.5 block font-semibold text-slate-900">{formatDate(user.created_at, locale)}</span>
          </p>
          <p>
            Réseaux connectés
            <span className="mt-0.5 block font-semibold text-slate-900">
              {accounts.length} / {PLATFORMS.length}
            </span>
          </p>
          <p>
            Agent
            <span className="mt-0.5 block font-semibold text-slate-900">
              {settings?.agent_paused === 1 ? "En pause" : "Actif"} ·{" "}
              {settings?.mode === "auto" ? "Automatique" : "Validation"}
            </span>
          </p>
        </div>

        <form action={updateProfileAction} className="mt-5 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="name">
                {t("auth.name")}
              </label>
              <input id="name" name="name" defaultValue={user.name ?? ""} className="input" />
            </div>
            <div>
              <label className="label" htmlFor="email">
                {t("auth.email")}
              </label>
              <input id="email" value={user.email} readOnly disabled className="input bg-slate-50 text-slate-500" />
            </div>
            <div>
              <label className="label" htmlFor="timezone">
                {t("field.timezone")}
              </label>
              <select id="timezone" name="timezone" defaultValue={user.timezone} className="select">
                {TIMEZONES.map((zone) => (
                  <option key={zone} value={zone}>
                    {zone}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <span className="label">Langue de l&apos;interface</span>
              <div className="flex gap-2">
                {[
                  { code: "fr", label: "Français" },
                  { code: "en", label: "English" },
                ].map((lang) => (
                  <form key={lang.code} action={setLocaleAction} className="flex-1">
                    <input type="hidden" name="locale" value={lang.code} />
                    <input type="hidden" name="next" value="/app/profile" />
                    <button
                      type="submit"
                      className={`w-full rounded-xl border px-3 py-2.5 text-sm font-medium ${
                        locale === lang.code
                          ? "border-indigo-600 bg-indigo-50 text-indigo-700"
                          : "border-slate-300 bg-white text-slate-600"
                      }`}
                    >
                      {lang.label}
                    </button>
                  </form>
                ))}
              </div>
            </div>
          </div>
          <button type="submit" className="btn-primary">
            <Icon name="check" className="h-4 w-4" />
            {t("common.save")}
          </button>
        </form>
      </section>

      <section className="card">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">{t("profile.logout")}</h2>
            <p className="mt-1 text-xs text-slate-500">Fermez la session sur cet appareil.</p>
          </div>
          <form action={logoutAction}>
            <button type="submit" className="btn-ghost">
              <Icon name="logout" className="h-4 w-4" />
              {t("nav.logout")}
            </button>
          </form>
        </div>
      </section>

      <section className="card border-rose-200">
        <h2 className="text-sm font-semibold text-rose-700">{t("profile.danger")}</h2>
        <p className="mt-1 text-xs leading-relaxed text-slate-500">{t("profile.delete_hint")}</p>
        <form action={deleteAccountAction} className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-end">
          <div className="flex-1">
            <label className="label" htmlFor="confirm">
              {t("profile.confirm")}
            </label>
            <input id="confirm" name="confirm" required className="input" placeholder="SUPPRIMER" />
          </div>
          <button type="submit" className="btn-danger">
            <Icon name="trash" className="h-4 w-4" />
            {t("profile.delete_account")}
          </button>
        </form>
      </section>
    </div>
  );
}
