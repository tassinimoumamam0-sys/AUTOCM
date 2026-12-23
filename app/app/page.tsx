import Link from "next/link";
import type { Metadata } from "next";
import { requireOnboarded } from "@/lib/auth";
import {
  countInboxNeedingApproval,
  countRepliesLastHour,
  getAccounts,
  getInbox,
  getLogs,
  getPlanPostsForDay,
  getPostsBetween,
  getSettings,
  getStats,
} from "@/lib/data";
import { MAX_POSTS_PER_DAY, MAX_REPLIES_PER_HOUR } from "@/lib/agent";
import { getDict } from "@/lib/i18n";
import { aiConfiguredForUser } from "@/lib/ai";
import { socialConfigured } from "@/lib/social";
import { formatDate, formatDay, formatTime, localDateKey, localWeekday } from "@/lib/util";
import { Banner, Empty, PageHeader, PlatformChips, StatusBadge } from "@/components/bits";
import { Icon } from "@/components/icons";
import { PlatformLogo } from "@/components/platform-logo";
import { isPlatformAvailable, PLATFORM_LABELS, PLATFORMS } from "@/lib/types";
import { approvePostAction, generateNowAction, rejectPostAction, toggleAgentPauseAction } from "./actions";

export const metadata: Metadata = { title: "Tableau de bord" };
export const dynamic = "force-dynamic";
export const maxDuration = 60;
export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{
    setup?: string;
    generated?: string;
    published?: string;
    dispatched?: string;
    reason?: string;
    title?: string;
  }>;
}) {
  const params = await searchParams;
  const user = await requireOnboarded();
  const settings = (await getSettings(user.id))!;
  const aiReady = await aiConfiguredForUser(user.id);
  const { locale, t } = await getDict();
  const tz = settings.timezone || user.timezone;
  const now = new Date();
  const todayKey = localDateKey(now, tz);

  const [accounts, todayPosts, upcoming, logs, stats, pendingInbox, repliesHour] = await Promise.all([
    getAccounts(user.id),
    getPlanPostsForDay(user.id, todayKey, tz),
    getPostsBetween(user.id, now.toISOString(), new Date(Date.now() + 30 * 86400_000).toISOString()),
    getLogs(user.id, 6),
    getStats(user.id, tz),
    countInboxNeedingApproval(user.id),
    countRepliesLastHour(user.id),
  ]);
  const inbox = await getInbox(user.id, 5);
  const nextUp = upcoming.filter((p) => p.status === "scheduled" || p.status === "pending").slice(0, 4);
  const paused = settings.agent_paused === 1;
  const activeAccounts = accounts.filter((a) => a.active === 1);
  const todayDone = todayPosts.filter((p) => p.status === "published").length;
  const statusLabel: Record<string, string> = {
    scheduled: t("common.scheduled"),
    pending: t("common.pending"),
    published: t("common.published"),
    failed: t("common.failed"),
    rejected: t("common.rejected"),
    ready: t("common.ready"),
    draft: t("common.draft"),
  };
  const weekday = localWeekday(now, tz);
  const youtubeReason = params.reason ?? "";
  const youtubeReasonMessages: Record<string, string> = {
    ai_not_configured:
      "Génération IA désactivée : aucune clé Gemini n'est configurée. Ajoutez votre clé dans Réglages › Clés API.",
    gemini_failed:
      "La génération du script vidéo par Gemini a échoué (clé refusée, quota atteint ou réponse vide).",
    github_not_configured:
      "Déclenchement GitHub Actions non configuré : vérifiez GITHUB_ACTIONS_TOKEN, GITHUB_OWNER et GITHUB_REPO.",
    github_network: "La connexion à l'API GitHub a échoué. Réessayez dans quelques minutes.",
    cooldown: "Une vidéo a déjà été programmée dans les 5 dernières heures. Réessayez plus tard.",
    no_eligible_user:
      "Aucune vidéo programmée : connectez et activez votre chaîne YouTube, et vérifiez que l'agent n'est pas en pause.",
    youtube_token:
      "Jeton YouTube illisible ou expiré : reconnectez votre chaîne YouTube dans « Mes comptes ».",
  };
  const generationFailedMessage =
    youtubeReasonMessages[youtubeReason] ??
    (youtubeReason.startsWith("github_")
      ? `Le déclenchement GitHub Actions a échoué (code ${youtubeReason.replace("github_", "")}).`
      : "Aucune publication générée. Vérifiez la configuration (clé Gemini dans Réglages › Clés API, GitHub Actions et chaîne YouTube connectée) et que l'agent n'est pas en pause.");

  return (
    <div className="space-y-5">
      <PageHeader
        title={`${t("dash.hello")} ${user.name?.split(" ")[0] || ""}`}
        subtitle={formatDay(now.toISOString(), locale, tz)}
        actions={
          <>
            <form action={toggleAgentPauseAction}>
              <input type="hidden" name="next" value="/app" />
              <button type="submit" className={paused ? "btn-primary" : "btn-ghost"}>
                <Icon name={paused ? "play" : "pause"} className="h-4 w-4" />
                {paused ? t("common.resume") : t("common.pause")}
              </button>
            </form>
            <form action={generateNowAction}>
              <button type="submit" className="btn-dark">
                <Icon name="sparkles" className="h-4 w-4" />
                {t("dash.generate")}
              </button>
            </form>
          </>
        }
      />

      {params.setup === "done" && (
        <Banner tone="success">
          Votre agent est configuré. Connectez un réseau puis générez vos premières publications.
        </Banner>
      )}
      {params.generated !== undefined && (
        <Banner
          tone={
            Number(params.generated) > 0 || params.dispatched === "1" ? "success" : "warning"
          }
        >
          {Number(params.generated) > 0 ? (
            <>
              {t("dash.generated")} {params.published && Number(params.published) > 0 ? `(${params.published} publiée(s))` : ""}
            </>
          ) : params.dispatched === "1" ? (
            <>
              Vidéo YouTube programmée{params.title ? ` : « ${params.title} »` : ""}. Le script a été
              généré par Gemini ; GitHub Actions assemble la vidéo et la publie sur votre chaîne dans
              quelques minutes.
            </>
          ) : (
            generationFailedMessage
          )}
        </Banner>
      )}
      {!socialConfigured() && <Banner tone="warning">{t("dash.demo_notice")}</Banner>}
      {!aiReady && (
        <Banner tone="warning">
          Génération IA désactivée : aucune clé Gemini n&apos;est configurée. Ajoutez-la dans{" "}
          <Link href="/app/settings" className="font-semibold underline">
            Réglages › Clés API
          </Link>
          .
        </Banner>
      )}
      {activeAccounts.length === 0 && (
        <Banner tone="info">
          Aucun réseau actif.{" "}
          <Link href="/app/accounts" className="font-semibold underline">
            Connectez vos comptes
          </Link>{" "}
          pour permettre à l&apos;agent de publier.
        </Banner>
      )}

      <section className="card min-w-0">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-slate-900">Réseaux</h2>
          <Link href="/app/accounts" className="text-xs font-medium text-indigo-600 hover:text-indigo-700">
            {t("nav.accounts")}
          </Link>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
          {PLATFORMS.map((platform) => {
            const available = isPlatformAvailable(platform);
            const account = accounts.find((a) => a.platform === platform);
            const active = account?.active === 1;
            return (
              <div
                key={platform}
                className={available ? "rounded-xl border border-slate-100 bg-white p-3" : "rounded-xl border border-slate-100 bg-slate-50/70 p-3"}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2">
                    <PlatformLogo platform={platform} muted={!available} className="h-5 w-5" />
                    <span className="text-xs font-semibold text-slate-900">{PLATFORM_LABELS[platform]}</span>
                  </span>
                  {!available ? (
                    <span className="badge-amber">Bientôt disponible</span>
                  ) : account ? (
                    <span className={active ? "badge-green" : "badge-amber"}>
                      <span className={`dot ${active ? "bg-emerald-500" : "bg-amber-500"}`} />
                      {active ? t("common.active") : t("common.paused")}
                    </span>
                  ) : (
                    <span className="badge-slate">{t("accounts.none")}</span>
                  )}
                </div>
                <div className="mt-2">
                  {available ? (
                    account ? (
                      <p className="truncate text-[11px] text-slate-500">{account.handle || t("accounts.connected")}</p>
                    ) : (
                      <Link href="/app/accounts" className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-700">
                        {t("common.connect")}
                      </Link>
                    )
                  ) : (
                    <button
                      type="button"
                      disabled
                      className="cursor-not-allowed text-[11px] font-semibold text-slate-400"
                    >
                      Bientôt disponible
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <section className="card min-w-0">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <span
                className={`grid h-11 w-11 place-items-center rounded-xl ${
                  paused ? "bg-amber-50 text-amber-600" : "bg-emerald-50 text-emerald-600"
                }`}
              >
                <Icon name={paused ? "pause" : "sparkles"} className="h-5 w-5" />
              </span>
              <div>
                <p className="text-sm font-semibold text-slate-900">{paused ? t("dash.agent_off") : t("dash.agent_on")}</p>
                <p className="text-xs text-slate-500">
                  {accounts.length} {locale === "fr" ? "réseau(x)" : "network(s)"} ·{" "}
                  {settings.mode === "auto" ? t("field.auto") : t("field.validation")}
                </p>
              </div>
            </div>
            <span className={paused ? "badge-amber" : "badge-green"}>
              <span className={`dot ${paused ? "bg-amber-500" : "bg-emerald-500"}`} />
              {paused ? t("common.paused") : t("common.active")}
            </span>
          </div>
          <div className="mt-4 grid grid-cols-3 gap-2">
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-xl font-bold text-slate-900">{todayPosts.length}</p>
              <p className="text-[10px] font-medium text-slate-500">{t("dash.today")}</p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-xl font-bold text-slate-900">{pendingInbox}</p>
              <p className="text-[10px] font-medium text-slate-500">{t("dash.inbox_pending")}</p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-xl font-bold text-slate-900">{stats.published}</p>
              <p className="text-[10px] font-medium text-slate-500">{t("stats.published")}</p>
            </div>
          </div>
          <div className="mt-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">{t("dash.next_label")}</p>
            {nextUp.length > 0 ? (
              <div className="mt-2 flex items-center gap-2 text-sm text-slate-700">
                <Icon name="clock" className="h-4 w-4 text-indigo-500" />
                <span className="font-medium">{formatDate(nextUp[0].scheduled_at, locale, tz)}</span>
                <span className="truncate text-slate-500">· {nextUp[0].content.slice(0, 54)}…</span>
              </div>
            ) : (
              <p className="mt-1 text-sm text-slate-400">{t("dash.no_posts")}</p>
            )}
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href="/app/calendar" className="btn-ghost btn-sm">
              <Icon name="calendar" className="h-3.5 w-3.5" />
              {t("nav.calendar")}
            </Link>
            <Link href="/app/settings" className="btn-ghost btn-sm">
              <Icon name="settings" className="h-3.5 w-3.5" />
              {t("nav.settings")}
            </Link>
            <Link href="/app/accounts" className="btn-ghost btn-sm">
              <Icon name="accounts" className="h-3.5 w-3.5" />
              {t("nav.accounts")}
            </Link>
          </div>
        </section>

        <section className="card min-w-0">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">{t("dash.quota")}</h2>
            <Link href="/app/settings" className="text-xs font-medium text-indigo-600 hover:text-indigo-700">
              {t("common.edit")}
            </Link>
          </div>
          <div className="mt-4 space-y-4">
            <QuotaBar
              label={t("dash.today")}
              value={todayPosts.length}
              max={Math.min(
                (settings.auto_posts_per_day ?? 15) + (settings.review_posts_per_day ?? 5),
                MAX_POSTS_PER_DAY,
              )}
              caption={`${todayDone} ${t("common.published").toLowerCase()}`}
            />
            <QuotaBar
              label={t("dash.quota_replies")}
              value={repliesHour}
              max={MAX_REPLIES_PER_HOUR}
              caption={`${inbox.filter((i) => i.status === "agent_replied").length} ${t("inbox.replied").toLowerCase()}`}
            />
            <div className="rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs text-slate-600">
              <p className="flex items-center justify-between">
                <span>{t("field.times")}</span>
                <span className="font-semibold text-slate-900">{settings.preferred_times}</span>
              </p>
              <p className="mt-1.5 flex items-center justify-between">
                <span>{t("field.mode")}</span>
                <span className="font-semibold text-slate-900">
                  {settings.mode === "auto" ? t("field.auto") : t("field.validation")}
                </span>
              </p>
            </div>
          </div>
        </section>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <section className="card min-w-0">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">{t("dash.today")}</h2>
            <Link href="/app/calendar" className="text-xs font-medium text-indigo-600 hover:text-indigo-700">
              {t("common.view_all")}
            </Link>
          </div>
          <div className="mt-3 divide-soft">
            {todayPosts.length === 0 ? (
              <div className="pt-3">
                <Empty
                  icon="calendar"
                  title={t("dash.no_posts")}
                  action={
                    <form action={generateNowAction}>
                      <button className="btn-primary btn-sm" type="submit">
                        <Icon name="sparkles" className="h-3.5 w-3.5" />
                        {t("dash.generate")}
                      </button>
                    </form>
                  }
                />
              </div>
            ) : (
              todayPosts.map((post) => (
                <div key={post.id} className="flex gap-3 py-3.5">
                  <div className="w-11 shrink-0 pt-0.5 text-xs font-bold text-indigo-600">
                    {formatTime(post.scheduled_at, locale, tz)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 text-sm text-slate-800">{post.content}</p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2">
                      <StatusBadge status={post.status} label={statusLabel[post.status] ?? post.status} />
                      <PlatformChips platforms={post.platforms} />
                      {post.demo === 1 && <span className="badge-slate">{t("common.demo")}</span>}
                    </div>
                    {post.status === "pending" && (
                      <div className="mt-2 flex gap-2">
                        <form action={approvePostAction}>
                          <input type="hidden" name="id" value={post.id} />
                          <input type="hidden" name="next" value="/app" />
                          <button className="btn-primary btn-sm" type="submit">
                            <Icon name="check" className="h-3 w-3" />
                            {t("common.approve")}
                          </button>
                        </form>
                        <form action={rejectPostAction}>
                          <input type="hidden" name="id" value={post.id} />
                          <input type="hidden" name="next" value="/app" />
                          <button className="btn-danger btn-sm" type="submit">
                            {t("common.reject")}
                          </button>
                        </form>
                      </div>
                    )}
                    {post.error && <p className="mt-1 text-[11px] text-rose-600">{post.error}</p>}
                  </div>
                  {post.image_url && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={post.image_url}
                      alt=""
                      className="h-14 w-14 shrink-0 rounded-lg border border-slate-100 object-cover"
                    />
                  )}
                </div>
              ))
            )}
          </div>
        </section>

        <div className="min-w-0 space-y-4">
          <section className="card min-w-0">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">{t("dash.upcoming")}</h2>
              <span className="text-[10px] font-medium text-slate-400">
                {weekday === 0 ? t("common.today") : ""}
              </span>
            </div>
            <div className="mt-3 divide-soft">
              {nextUp.length === 0 ? (
                <p className="pt-3 text-sm text-slate-400">{t("dash.no_posts")}</p>
              ) : (
                nextUp.map((post) => (
                  <div key={post.id} className="flex items-start justify-between gap-2 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-slate-700">{post.content}</p>
                      <p className="mt-0.5 text-[10px] text-slate-400">
                        {formatDate(post.scheduled_at, locale, tz)}
                      </p>
                    </div>
                    <StatusBadge status={post.status} label={statusLabel[post.status] ?? post.status} />
                  </div>
                ))
              )}
            </div>
          </section>

          <section className="card min-w-0">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">{t("nav.inbox")}</h2>
              <Link href="/app/inbox" className="text-xs font-medium text-indigo-600 hover:text-indigo-700">
                {t("common.view_all")}
              </Link>
            </div>
            <div className="mt-3 space-y-2.5">
              {pendingInbox > 0 && (
                <Link href="/app/inbox" className="flex items-center gap-2 rounded-xl bg-amber-50 px-3 py-2.5 text-xs font-semibold text-amber-800">
                  <Icon name="alert" className="h-4 w-4" />
                  {pendingInbox} {t("dash.inbox_pending")}
                </Link>
              )}
              {inbox.length === 0 && <p className="text-sm text-slate-400">{t("inbox.empty")}</p>}
              {inbox.slice(0, 3).map((item) => (
                <div key={item.id} className="rounded-xl border border-slate-100 p-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                    {item.author} · {item.platform}
                  </p>
                  <p className="mt-1 line-clamp-2 text-xs text-slate-600">{item.body}</p>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>

      <section className="card min-w-0">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">{t("dash.recent")}</h2>
          <Link href="/app/activity" className="text-xs font-medium text-indigo-600 hover:text-indigo-700">
            {t("common.view_all")}
          </Link>
        </div>
        <div className="mt-3 divide-soft">
          {logs.length === 0 && <p className="pt-2 text-sm text-slate-400">{t("activity.empty")}</p>}
          {logs.map((entry) => (
            <div key={entry.id} className="flex items-start gap-3 py-2.5 text-xs">
              <span
                className={`mt-0.5 dot ${
                  entry.level === "error" ? "bg-rose-500" : entry.level === "warn" ? "bg-amber-500" : "bg-emerald-500"
                }`}
              />
              <p className="flex-1 text-slate-600">{entry.message}</p>
              <span className="shrink-0 text-[10px] text-slate-400">{formatTime(entry.created_at, locale, tz)}</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

function QuotaBar({
  label,
  value,
  max,
  caption,
}: {
  label: string;
  value: number;
  max: number;
  caption: string;
}) {
  const percent = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div>
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-slate-700">{label}</span>
        <span className="font-semibold text-slate-900">
          {value}/{max}
        </span>
      </div>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100">
        <div className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-cyan-500" style={{ width: `${percent}%` }} />
      </div>
      <p className="mt-1 text-[10px] text-slate-400">{caption}</p>
    </div>
  );
}
