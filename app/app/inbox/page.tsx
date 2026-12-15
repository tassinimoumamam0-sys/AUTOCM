import Link from "next/link";
import type { Metadata } from "next";
import { requireOnboarded } from "@/lib/auth";
import { getInbox, getPendingApprovalPosts, getSettings } from "@/lib/data";
import { getDict } from "@/lib/i18n";
import { socialConfigured } from "@/lib/social";
import { formatDate } from "@/lib/util";
import { Banner, Empty, PageHeader, StatusBadge } from "@/components/bits";
import { Icon } from "@/components/icons";
import {
  approvePostAction,
  ignoreInboxAction,
  rejectPostAction,
  replyInboxAction,
} from "../actions";
import type { InboxItem } from "@/lib/types";
import type { TranslationKey } from "@/lib/dictionaries";

export const metadata: Metadata = { title: "Boîte de réception" };

export default async function InboxPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string; replied?: string; error?: string }>;
}) {
  const params = await searchParams;
  const user = await requireOnboarded();
  const settings = (await getSettings(user.id))!;
  const { locale, t } = await getDict();
  const tz = settings.timezone || user.timezone;
  const filter = params.filter === "needs" || params.filter === "replied" ? params.filter : "all";
  const [items, pendingPosts] = await Promise.all([
    getInbox(user.id, 100),
    getPendingApprovalPosts(user.id),
  ]);

  const filtered = items.filter((item) => {
    if (filter === "needs") return item.status === "needs_approval";
    if (filter === "replied") return item.status === "agent_replied" || item.status === "approved";
    return true;
  });
  const needsCount = items.filter((i) => i.status === "needs_approval").length;
  const repliedCount = items.filter((i) => i.status === "agent_replied" || i.status === "approved").length;

  return (
    <div className="space-y-5">
      <PageHeader title={t("inbox.title")} subtitle={t("inbox.sub")} />
      {params.error === "send" && (
        <Banner tone="error">
          La réponse n&apos;a pas pu être envoyée au réseau. Elle est conservée ci-dessous.
        </Banner>
      )}
      {params.replied && <Banner tone="success">Réponse envoyée au réseau.</Banner>}
      {needsCount > 0 && (
        <Banner tone="warning">
          {needsCount} message(s) attendent votre validation. L&apos;agent n&apos;y a pas répondu publiquement.
        </Banner>
      )}

      {pendingPosts.length > 0 && (
        <section className="card">
          <h2 className="text-sm font-semibold text-slate-900">{t("inbox.pending_posts")}</h2>
          <div className="mt-3 space-y-2">
            {pendingPosts.map((post) => (
              <div key={post.id} className="rounded-xl border border-amber-100 bg-amber-50/50 p-3">
                <p className="whitespace-pre-line text-sm text-slate-800">{post.content}</p>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-500">
                    {formatDate(post.scheduled_at, locale, tz)} · {post.platforms}
                  </span>
                  <div className="flex gap-2">
                    <form action={approvePostAction}>
                      <input type="hidden" name="id" value={post.id} />
                      <input type="hidden" name="next" value="/app/inbox" />
                      <button className="btn-primary btn-sm" type="submit">
                        {t("common.approve")}
                      </button>
                    </form>
                    <form action={rejectPostAction}>
                      <input type="hidden" name="id" value={post.id} />
                      <input type="hidden" name="next" value="/app/inbox" />
                      <button className="btn-danger btn-sm" type="submit">
                        {t("common.reject")}
                      </button>
                    </form>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="flex flex-wrap gap-2">
        {[
          { key: "all", label: t("common.all"), count: items.length },
          { key: "needs", label: t("inbox.needs"), count: needsCount },
          { key: "replied", label: t("inbox.replied"), count: repliedCount },
        ].map((tab) => (
          <Link
            key={tab.key}
            href={`/app/inbox?filter=${tab.key}`}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold ${
              filter === tab.key ? "bg-slate-900 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200"
            }`}
          >
            {tab.label} ({tab.count})
          </Link>
        ))}
      </div>

      {filtered.length === 0 ? (
        <Empty icon="inbox" title={t("inbox.empty")} body="Les commentaires et messages reçus apparaîtront ici." />
      ) : (
        <div className="space-y-3">
          {filtered.map((item) => (
            <InboxCard key={item.id} item={item} labels={t} locale={locale} tz={tz} live={socialConfigured()} />
          ))}
        </div>
      )}

    </div>
  );
}

function statusOf(item: InboxItem, t: (key: TranslationKey) => string): { status: string; label: string } {
  switch (item.status) {
    case "needs_approval":
      return { status: "pending", label: t("common.pending") };
    case "agent_replied":
      return { status: "published", label: t("inbox.replied") };
    case "approved":
      return { status: "published", label: t("common.approve") };
    case "ignored":
      return { status: "rejected", label: t("inbox.ignore") };
    default:
      return { status: "scheduled", label: t("inbox.new") };
  }
}

function InboxCard({
  item,
  labels,
  locale,
  tz,
  live,
}: {
  item: InboxItem;
  labels: (key: TranslationKey) => string;
  locale: string;
  tz: string;
  live: boolean;
}) {
  const needsAction = item.status === "needs_approval" || item.status === "new";
  const badge = statusOf(item, labels);
  return (
    <section className={`card ${item.status === "needs_approval" ? "border-amber-200" : ""}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="grid h-8 w-8 place-items-center rounded-full bg-slate-100 text-xs font-bold text-slate-600">
            {item.author.slice(0, 2).toUpperCase()}
          </span>
          <div>
            <p className="text-sm font-semibold text-slate-900">{item.author}</p>
            <p className="text-[10px] uppercase tracking-wide text-slate-400">
              {item.kind} · {item.platform} · {formatDate(item.created_at, locale, tz)}
            </p>
          </div>
        </div>
        <StatusBadge status={badge.status} label={badge.label} />
      </div>

      <p className="mt-3 whitespace-pre-line text-sm text-slate-700">{item.body}</p>

      {item.reason && (
        <p className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-800">
          <Icon name="alert" className="h-3.5 w-3.5" />
          {labels("inbox.reason")} : {item.reason}
        </p>
      )}

      {item.reply && (
        <div className="mt-3 rounded-xl border border-slate-100 bg-slate-50 p-3">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
            {item.status === "needs_approval" ? labels("inbox.agent_reply") : labels("inbox.replied")}
          </p>
          <p className="mt-1 text-sm text-slate-700">{item.reply}</p>
        </div>
      )}

      {needsAction && (
        <form action={replyInboxAction} className="mt-3 space-y-2">
          <input type="hidden" name="id" value={item.id} />
          <textarea
            name="reply"
            rows={2}
            required
            defaultValue={item.reply ?? ""}
            placeholder={labels("inbox.reply")}
            className="textarea min-h-20"
          />
          <div className="flex flex-wrap gap-2">
            <button type="submit" className="btn-primary btn-sm">
              <Icon name="send" className="h-3.5 w-3.5" />
              {labels("inbox.approve_send")}
            </button>
            <button type="submit" formAction={ignoreInboxAction} className="btn-ghost btn-sm">
              {labels("inbox.ignore")}
            </button>
          </div>
          <p className="text-[10px] text-slate-400">
            {live
              ? "La réponse est envoyée au réseau via son API officielle."
              : "La réponse ne peut pas être envoyée : aucune API sociale n'est configurée."}
          </p>
        </form>
      )}
    </section>
  );
}
