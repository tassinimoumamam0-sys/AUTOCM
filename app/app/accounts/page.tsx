import type { Metadata } from "next";
import { requireOnboarded } from "@/lib/auth";
import { getAccounts } from "@/lib/data";
import { getDict } from "@/lib/i18n";
import { missingEnvForPlatform, providerForPlatform } from "@/lib/social";
import {
  isPlatformAvailable,
  PLATFORM_LABELS,
  PLATFORMS,
  parsePlatforms,
  type Platform,
} from "@/lib/types";
import { formatDate } from "@/lib/util";
import { Banner, PageHeader } from "@/components/bits";
import { Icon } from "@/components/icons";
import { PlatformLogo } from "@/components/platform-logo";
import { disconnectAccountAction, toggleAccountAction } from "../actions";

export const metadata: Metadata = { title: "Mes comptes" };

const ERROR_TEXT: Record<string, string> = {
  config: "Configuration OAuth incomplète pour ce réseau. Ajoutez les variables manquantes dans Vercel, puis redéployez.",
  oauth: "Connexion refusée par le réseau. Vérifiez les URI de redirection et les autorisations de l'application.",
  denied: "Connexion annulée sur la page du réseau.",
  state: "Session de connexion expirée ou invalide. Réessayez.",
  token: "Le réseau n'a pas renvoyé de jeton d'accès. Vérifiez les identifiants de l'application.",
  profile: "Lecture du profil LinkedIn impossible. Vérifiez les produits « Sign In with LinkedIn » et « Share on LinkedIn ».",
  pages: "Lecture des Pages Facebook impossible. Vérifiez les autorisations demandées à Meta.",
  no_pages: "Aucune Page Facebook trouvée pour ce compte. Créez une Page ou demandez à en être administrateur.",
  channel: "Lecture de la chaîne YouTube impossible. Vérifiez que l'API YouTube Data v3 est activée.",
  no_channel: "Aucune chaîne YouTube trouvée pour ce compte Google. Créez une chaîne puis réessayez.",
  network: "Erreur réseau pendant la connexion. Réessayez.",
  provider: "Réseau inconnu.",
  session: "Reconnectez-vous puis réessayez.",
  coming_soon: "Ce réseau arrive bientôt. Seul YouTube est connectable pour le moment.",
};

const PLATFORM_NOTES: Record<Platform, string> = {
  facebook: "Publication sur votre Page Facebook. Connexion Meta en préparation.",
  instagram: "Compte Instagram professionnel lié à une Page Facebook. Connexion Meta en préparation.",
  linkedin: "Publication sur votre profil personnel LinkedIn. Connexion LinkedIn en préparation.",
  youtube: "Publication automatique de vidéos et suivi des statistiques de votre chaîne.",
};

function connectHref(platform: Platform): string {
  return `/api/auth/social/${providerForPlatform(platform)}`;
}

export default async function AccountsPage({
  searchParams,
}: {
  searchParams: Promise<{
    connected?: string;
    disconnected?: string;
    error?: string;
    provider?: string;
  }>;
}) {
  const params = await searchParams;
  const user = await requireOnboarded();
  const { locale, t } = await getDict();
  const accounts = await getAccounts(user.id);
  const connected = params.connected ? parsePlatforms(params.connected) : [];

  return (
    <div className="space-y-5">
      <PageHeader title={t("accounts.title")} subtitle={t("accounts.sub")} />
      {connected.length > 0 && (
        <Banner tone="success">
          Compte(s) connecté(s) : {connected.map((p) => PLATFORM_LABELS[p]).join(", ")}.
        </Banner>
      )}
      {params.disconnected && <Banner tone="success">Réseau déconnecté. Son jeton a été supprimé de la base.</Banner>}
      {params.error && (
        <Banner tone="error">
          {ERROR_TEXT[params.error] ?? ERROR_TEXT.oauth}
          {params.provider ? ` (${params.provider})` : ""}
        </Banner>
      )}

      <section className="card">
        <h2 className="text-sm font-semibold text-slate-900">YouTube disponible aujourd&apos;hui</h2>
        <p className="mt-2 text-xs leading-relaxed text-slate-600">
          AutoCM se concentre sur YouTube : connexion OAuth 2.0 réelle avec YouTube Data API v3,
          jetons chiffrés conservés dans Turso, génération automatique de vidéos par Gemini toutes
          les 5 heures via GitHub Actions et statistiques réelles de votre chaîne.
        </p>
        <p className="mt-2 text-[11px] text-slate-500">
          Facebook, Instagram et LinkedIn arrivent bientôt : leurs logos restent visibles ci-dessous
          avec un badge « Bientôt disponible ». Aucun mot de passe social n&apos;est saisi dans
          l&apos;application.
        </p>
      </section>

      <div className="grid gap-3 sm:grid-cols-2">
        {PLATFORMS.map((platform) => {
          const available = isPlatformAvailable(platform);
          const account = accounts.find((a) => a.platform === platform);
          const active = account?.active === 1;
          const missing = available ? missingEnvForPlatform(platform) : [];
          const configured = available && missing.length === 0;
          return (
            <section
              key={platform}
              className={`card ${available ? "" : "bg-slate-50/70"}`}
              aria-disabled={!available}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="grid h-10 w-10 place-items-center rounded-xl bg-white shadow-sm">
                    <PlatformLogo
                      platform={platform}
                      muted={!available}
                      className="h-6 w-6"
                    />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{PLATFORM_LABELS[platform]}</p>
                    <p className="text-[11px] text-slate-500">
                      {available
                        ? account
                          ? account.handle || t("accounts.connected")
                          : t("accounts.none")
                        : "Prochainement"}
                    </p>
                  </div>
                </div>
                {!available ? (
                  <span className="badge-amber">Bientôt disponible</span>
                ) : account ? (
                  <span className={active ? "badge-green" : "badge-amber"}>
                    <span className={`dot ${active ? "bg-emerald-500" : "bg-amber-500"}`} />
                    {active ? t("common.active") : t("accounts.paused_network")}
                  </span>
                ) : (
                  <span className="badge-slate">{t("accounts.none")}</span>
                )}
              </div>

              <p className="mt-3 text-[11px] leading-relaxed text-slate-500">{PLATFORM_NOTES[platform]}</p>

              {available && account ? (
                <p className="mt-2 text-[10px] text-slate-400">
                  Connecté le {formatDate(account.connected_at, locale)}
                </p>
              ) : null}

              {available && !configured && (
                <p className="mt-3 rounded-lg bg-amber-50 px-2.5 py-2 text-[11px] leading-relaxed text-amber-800">
                  Variables manquantes dans Vercel : <strong>{missing.join(", ")}</strong>.
                </p>
              )}

              <div className="mt-3 flex flex-wrap gap-2">
                {!available ? (
                  <button type="button" className="btn-ghost btn-sm cursor-not-allowed opacity-60" disabled>
                    <Icon name="clock" className="h-3.5 w-3.5" />
                    Bientôt disponible
                  </button>
                ) : (
                  configured && (
                    <a href={connectHref(platform)} className={account ? "btn-ghost btn-sm" : "btn-primary btn-sm"}>
                      <Icon name="link" className="h-3.5 w-3.5" />
                      {account ? "Reconnecter" : t("common.connect")}
                    </a>
                  )
                )}
                {available && account && (
                  <>
                    <form action={toggleAccountAction}>
                      <input type="hidden" name="platform" value={platform} />
                      <input type="hidden" name="active" value={active ? "0" : "1"} />
                      <button type="submit" className="btn-ghost btn-sm">
                        <Icon name={active ? "pause" : "play"} className="h-3 w-3" />
                        {active ? t("common.pause") : t("common.resume")}
                      </button>
                    </form>
                    <form action={disconnectAccountAction}>
                      <input type="hidden" name="platform" value={platform} />
                      <button type="submit" className="btn-danger btn-sm">
                        {t("common.disconnect")}
                      </button>
                    </form>
                  </>
                )}
              </div>
              {available && account && !active && (
                <p className="mt-2 text-[11px] text-amber-600">En pause : l&apos;agent ignore ce réseau.</p>
              )}
            </section>
          );
        })}
      </div>

      <section className="card">
        <h2 className="text-sm font-semibold text-slate-900">Fonctionnement de la connexion</h2>
        <div className="mt-3 space-y-2 text-xs leading-relaxed text-slate-600">
          <p className="flex gap-2">
            <Icon name="check" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
            AutoCM appelle directement les API officielles et gratuites. Aujourd&apos;hui : YouTube
            Data API v3. Bientôt : Meta Graph API (Facebook Pages, Instagram Graph API) et LinkedIn
            Posts API.
          </p>
          <p className="flex gap-2">
            <Icon name="check" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
            Les jetons OAuth sont chiffrés (AES-256-GCM) dans Turso. Ils ne sont jamais affichés dans
            l&apos;interface.
          </p>
          <p className="flex gap-2">
            <Icon name="check" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
            « Déconnecter » supprime le jeton dans AutoCM. Pensez aussi à retirer l&apos;autorisation
            dans les paramètres de sécurité du réseau si nécessaire.
          </p>
        </div>
      </section>
    </div>
  );
}
