import type { Metadata } from "next";
import { requireOnboarded } from "@/lib/auth";
import { getLogs, getSettings } from "@/lib/data";
import { getDict } from "@/lib/i18n";
import { Empty, PageHeader } from "@/components/bits";
import { formatDate } from "@/lib/util";

export const metadata: Metadata = { title: "Journal d'activité" };

const TYPES: Record<string, string> = {
  generation: "Génération",
  publication: "Publication",
  publication_error: "Échec",
  reply: "Réponse",
  escalation: "Validation",
  approval: "Validation",
  settings: "Réglages",
  account: "Compte",
  asset: "Bibliothèque",
  asset_delete: "Bibliothèque",
  manual_post: "Publication",
  post_update: "Publication",
  post_delete: "Publication",
  quota: "Quota",
  profile: "Profil",
  inbox: "Boîte de réception",
  agent: "Agent",
  daily_report: "Rapport",
  account_create: "Compte",
  publication_ready: "Prêt à publier",
  image_generation_error: "Photo IA",
  youtube_dispatch: "Vidéo YouTube",
  youtube_dispatch_error: "Vidéo YouTube",
  youtube_auto: "Vidéo YouTube",
  youtube_auto_error: "Vidéo YouTube",
  agent_qa_block: "Contrôle qualité",
  agent_qa_pass: "Contrôle qualité",
  agent_dry_run: "Simulation (dry-run)",
  generation_skip: "Génération",
};

export default async function ActivityPage() {
  const user = await requireOnboarded();
  const settings = (await getSettings(user.id))!;
  const { locale, t } = await getDict();
  const tz = settings.timezone || user.timezone;
  const logs = await getLogs(user.id, 150);

  return (
    <div className="space-y-5">
      <PageHeader title={t("activity.title")} subtitle={t("activity.sub")} />
      {logs.length === 0 ? (
        <Empty icon="activity" title={t("activity.empty")} />
      ) : (
        <section className="card">
          <ol className="divide-soft">
            {logs.map((entry) => (
              <li key={entry.id} className="flex items-start gap-3 py-3">
                <span
                  className={`mt-1 grid h-7 w-7 shrink-0 place-items-center rounded-lg ${
                    entry.level === "error"
                      ? "bg-rose-50 text-rose-600"
                      : entry.level === "warn"
                        ? "bg-amber-50 text-amber-600"
                        : "bg-slate-100 text-slate-500"
                  }`}
                >
                  <span className="dot bg-current" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-slate-700">{entry.message}</p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-2 text-[10px] text-slate-400">
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 font-semibold text-slate-500">
                      {TYPES[entry.type] ?? entry.type}
                    </span>
                    {formatDate(entry.created_at, locale, tz)}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}
