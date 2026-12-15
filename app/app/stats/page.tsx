import type { Metadata } from "next";
import { requireOnboarded } from "@/lib/auth";
import { getSettings, getStats } from "@/lib/data";
import { getDict } from "@/lib/i18n";
import { Empty, PageHeader, StatusBadge } from "@/components/bits";
import { localDateKey } from "@/lib/util";
import { Icon } from "@/components/icons";

export const metadata: Metadata = { title: "Statistiques" };

export default async function StatsPage() {
  const user = await requireOnboarded();
  const settings = (await getSettings(user.id))!;
  const { locale, t } = await getDict();
  const tz = settings.timezone || user.timezone;
  const stats = await getStats(user.id, tz);
  const nf = new Intl.NumberFormat(locale === "fr" ? "fr-FR" : "en-GB");
  const maxReach = Math.max(...stats.daily.map((d) => d.reach), 1);
  const weekday = (day: string) =>
    new Intl.DateTimeFormat(locale === "fr" ? "fr-FR" : "en-GB", { weekday: "short", timeZone: "UTC" }).format(
      new Date(`${day}T12:00:00Z`),
    );

  const cards = [
    { label: t("stats.reach"), value: nf.format(stats.reach), icon: "stats" as const, tone: "bg-indigo-50 text-indigo-600" },
    { label: t("stats.engagement"), value: nf.format(stats.engagement), icon: "activity" as const, tone: "bg-emerald-50 text-emerald-600" },
    {
      label: t("stats.rate"),
      value: `${stats.rate.toFixed(1)} %`,
      icon: "sparkles" as const,
      tone: "bg-cyan-50 text-cyan-600",
    },
    {
      label: t("stats.published"),
      value: nf.format(stats.published),
      icon: "check" as const,
      tone: "bg-amber-50 text-amber-600",
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader title={t("stats.title")} subtitle={t("stats.sub")} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {cards.map((card) => (
          <div key={card.label} className="card p-4">
            <span className={`grid h-9 w-9 place-items-center rounded-xl ${card.tone}`}>
              <Icon name={card.icon} className="h-4.5 w-4.5" />
            </span>
            <p className="mt-3 text-2xl font-bold tracking-tight text-slate-900">{card.value}</p>
            <p className="text-[11px] font-medium text-slate-500">{card.label}</p>
          </div>
        ))}
      </div>

      <section className="card">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">{t("stats.last7")}</h2>
          <span className="text-[10px] font-medium text-slate-400">Portée · engagement</span>
        </div>
        <div className="mt-6 flex h-40 items-end gap-2 sm:gap-4">
          {stats.daily.map((day) => {
            const height = Math.max(4, Math.round((day.reach / maxReach) * 100));
            const engagementHeight = day.reach > 0 ? Math.max(2, Math.round((day.engagement / maxReach) * 100)) : 0;
            return (
              <div key={day.day} className="flex flex-1 flex-col items-center gap-2">
                <div className="flex w-full max-w-12 flex-1 items-end justify-center gap-0.5">
                  <div
                    className="w-full rounded-t-md bg-gradient-to-t from-indigo-600 to-indigo-400"
                    style={{ height: `${height}%` }}
                    title={`${nf.format(day.reach)}`}
                  />
                  <div
                    className="w-1.5 rounded-t bg-emerald-400"
                    style={{ height: `${engagementHeight}%` }}
                    title={`${nf.format(day.engagement)}`}
                  />
                </div>
                <span className="text-[10px] font-medium capitalize text-slate-400">
                  {localDateKey(new Date(`${day.day}T12:00:00Z`), tz) === localDateKey(new Date(), tz)
                    ? t("common.today").slice(0, 3)
                    : weekday(day.day)}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      <section className="card">
        <h2 className="text-sm font-semibold text-slate-900">{t("stats.best")}</h2>
        {stats.best.length === 0 ? (
          <div className="mt-3">
            <Empty icon="stats" title={t("stats.empty")} body="Publiez vos premiers contenus pour voir les résultats." />
          </div>
        ) : (
          <div className="mt-3 divide-soft">
            {stats.best.map((post, index) => (
              <div key={post.id} className="flex items-start gap-3 py-3">
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-slate-100 text-xs font-bold text-slate-600">
                  {index + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 text-sm text-slate-800">{post.content}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <StatusBadge status="published" label={t("common.published")} />
                    <span className="text-[10px] text-slate-400">{nf.format(post.reach)} {t("stats.reach").toLowerCase()}</span>
                    <span className="text-[10px] text-slate-400">
                      {nf.format(post.engagement)} {t("stats.engagement").toLowerCase()}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
      {stats.published > 0 && (
        <p className="text-center text-[11px] text-slate-400">
          Statistiques lues directement sur les API officielles (Meta, LinkedIn, YouTube) : portée =
          impressions ou vues, engagement = likes + commentaires + partages.
        </p>
      )}
    </div>
  );
}
