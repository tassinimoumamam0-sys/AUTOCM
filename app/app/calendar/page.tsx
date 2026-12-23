import type { Metadata } from "next";
import { requireOnboarded } from "@/lib/auth";
import { getAssets, getPostsBetween, getSettings } from "@/lib/data";
import { getDict } from "@/lib/i18n";
import { isPlatformAvailable, PLATFORMS, PLATFORM_LABELS, parsePlatforms, type Post } from "@/lib/types";
import { formatDay, formatTime, localDateKey, toLocalInput } from "@/lib/util";
import { Banner, Empty, PageHeader, PlatformChips, StatusBadge } from "@/components/bits";
import { Icon } from "@/components/icons";
import {
  approvePostAction,
  createPostAction,
  deletePostAction,
  rejectPostAction,
  updatePostAction,
} from "../actions";

export const metadata: Metadata = { title: "Calendrier" };
export const maxDuration = 60;

export default async function CalendarPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  const params = await searchParams;
  const user = await requireOnboarded();
  const settings = (await getSettings(user.id))!;
  const { locale, t } = await getDict();
  const tz = settings.timezone || user.timezone;
  const from = new Date(Date.now() - 14 * 86400_000).toISOString();
  const to = new Date(Date.now() + 90 * 86400_000).toISOString();
  const [posts, assets] = await Promise.all([
    getPostsBetween(user.id, from, to),
    settings.content_type === "texte" ? Promise.resolve([]) : getAssets(user.id),
  ]);

  const groups = new Map<string, Post[]>();
  for (const post of posts) {
    const key = localDateKey(new Date(post.scheduled_at), tz);
    groups.set(key, [...(groups.get(key) ?? []), post]);
  }
  const statusLabel: Record<string, string> = {
    scheduled: t("common.scheduled"),
    pending: t("common.pending"),
    published: t("common.published"),
    failed: t("common.failed"),
    rejected: t("common.rejected"),
    ready: t("common.ready"),
    draft: t("common.draft"),
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title={t("cal.title")}
        subtitle={t("cal.sub")}
        actions={
          <a href="#new-post" className="btn-primary">
            <Icon name="plus" className="h-4 w-4" />
            {t("cal.add")}
          </a>
        }
      />
      {params.saved && <Banner tone="success">{t("common.saved")}</Banner>}
      {params.error === "content" && <Banner tone="error">Le texte et au moins un réseau sont obligatoires.</Banner>}
      {params.error === "platforms" && <Banner tone="error">Choisissez au moins un réseau.</Banner>}
      {params.error === "youtube_video" && (
        <Banner tone="error">
          YouTube publie uniquement des vidéos. Choisissez une vidéo (MP4, MOV ou WebM) dans la
          bibliothèque, ou utilisez « Générer maintenant » pour créer une vidéo automatiquement.
        </Banner>
      )}

      {groups.size === 0 ? (
        <Empty
          icon="calendar"
          title={t("cal.empty")}
          body="Ajoutez une publication manuelle ou lancez une génération depuis le tableau de bord."
        />
      ) : (
        <div className="space-y-4">
          {[...groups.entries()].map(([day, dayPosts]) => (
            <section key={day} className="card">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-sm font-semibold capitalize text-slate-900">
                  {formatDay(dayPosts[0].scheduled_at, locale, tz)}
                </h2>
                <span className="badge-slate">{dayPosts.length}</span>
              </div>
              <div className="space-y-2">
                {dayPosts.map((post) => (
                  <PostRow
                    key={post.id}
                    post={post}
                    assets={assets}
                    tz={tz}
                    locale={locale}
                    labels={{
                      edit: t("common.edit"),
                      delete: t("common.delete"),
                      content: t("cal.content"),
                      platforms: t("cal.platforms"),
                      datetime: t("cal.datetime"),
                      image: t("cal.image"),
                      noImage: t("cal.no_image"),
                      save: t("common.save"),
                      approve: t("common.approve"),
                      reject: t("common.reject"),
                      agent: t("cal.agent"),
                      manual: t("cal.manual"),
                      download: "Télécharger l'image",
                    }}
                    statusLabel={statusLabel[post.status] ?? post.status}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      <section id="new-post" className="card">
        <h2 className="text-sm font-semibold text-slate-900">{t("cal.add")}</h2>
        <form action={createPostAction} className="mt-4 space-y-4">
          <div>
            <label className="label" htmlFor="new-content">
              {t("cal.content")}
            </label>
            <textarea id="new-content" name="content" required rows={4} className="textarea" placeholder="Écrivez votre publication…" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="new-date">
                {t("cal.datetime")}
              </label>
              <input
                id="new-date"
                name="scheduled_at"
                type="datetime-local"
                required
                defaultValue={toLocalInput(new Date(Date.now() + 3600_000).toISOString(), tz)}
                className="input"
              />
            </div>
            <div>
              <label className="label" htmlFor="new-image">
                {t("cal.image")}
              </label>
              <select id="new-image" name="asset_id" className="select">
                <option value="">{t("cal.no_image")}</option>
                {assets.map((asset) => (
                  <option key={asset.id} value={asset.id}>
                    {asset.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <span className="label">{t("cal.platforms")}</span>
            <div className="flex flex-wrap gap-2">
              {PLATFORMS.map((platform) =>
                isPlatformAvailable(platform) ? (
                  <label
                    key={platform}
                    className="cursor-pointer rounded-full border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 has-[:checked]:border-indigo-600 has-[:checked]:bg-indigo-600 has-[:checked]:text-white"
                  >
                    <input type="checkbox" name="platforms" value={platform} className="sr-only" />
                    {PLATFORM_LABELS[platform]}
                  </label>
                ) : (
                  <span
                    key={platform}
                    className="cursor-not-allowed rounded-full border border-slate-100 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-400"
                  >
                    {PLATFORM_LABELS[platform]} · Bientôt disponible
                  </span>
                ),
              )}
            </div>
          </div>
          <button type="submit" className="btn-primary">
            <Icon name="plus" className="h-4 w-4" />
            {t("common.add")}
          </button>
        </form>
      </section>
    </div>
  );
}

function PostRow({
  post,
  assets,
  tz,
  locale,
  labels,
  statusLabel,
}: {
  post: Post;
  assets: { id: string; name: string }[];
  tz: string;
  locale: string;
  labels: Record<string, string>;
  statusLabel: string;
}) {
  const selected = parsePlatforms(post.platforms);
  const currentAsset = post.image_url?.startsWith("/api/assets/")
    ? post.image_url.replace("/api/assets/", "")
    : "";
  return (
    <div className="rounded-xl border border-slate-100 bg-white p-3">
      <div className="flex items-start gap-3">
        <div className="w-10 shrink-0 pt-0.5 text-[11px] font-bold text-indigo-600">
          {formatTime(post.scheduled_at, locale, tz)}
        </div>
        <div className="min-w-0 flex-1">
          <p className="whitespace-pre-line text-sm text-slate-800">{post.content}</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <StatusBadge status={post.status} label={statusLabel} />
            <PlatformChips platforms={post.platforms} />
            <span className="badge-slate">{post.origin === "agent" ? labels.agent : labels.manual}</span>
            {post.escalation_reason && (
              <span className="text-[10px] font-medium text-amber-600">{post.escalation_reason}</span>
            )}
          </div>
          {post.status === "ready" && post.image_url && (
            <a
              href={post.image_url}
              download
              className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:text-indigo-700"
            >
              <Icon name="image" className="h-3.5 w-3.5" />
              Télécharger l&apos;image
            </a>
          )}
          {(post.status === "pending" || post.status === "draft") && (
            <div className="mt-2 flex gap-2">
              <form action={approvePostAction}>
                <input type="hidden" name="id" value={post.id} />
                <input type="hidden" name="next" value="/app/calendar" />
                <button className="btn-primary btn-sm" type="submit">
                  <Icon name="check" className="h-3 w-3" />
                  {labels.approve}
                </button>
              </form>
              <form action={rejectPostAction}>
                <input type="hidden" name="id" value={post.id} />
                <input type="hidden" name="next" value="/app/calendar" />
                <button className="btn-danger btn-sm" type="submit">
                  {labels.reject}
                </button>
              </form>
            </div>
          )}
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
      <details className="group mt-2">
        <summary className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800">
          <Icon name="edit" className="h-3.5 w-3.5" />
          {labels.edit}
        </summary>
        <div className="mt-3 space-y-3 border-t border-slate-100 pt-3">
          <form action={updatePostAction} className="space-y-3">
            <input type="hidden" name="id" value={post.id} />
            <textarea name="content" defaultValue={post.content} rows={4} className="textarea" required />
            <div className="grid gap-3 sm:grid-cols-2">
              <input
                type="datetime-local"
                name="scheduled_at"
                defaultValue={toLocalInput(post.scheduled_at, tz)}
                className="input"
                required
              />
              <select name="asset_id" defaultValue={currentAsset} className="select">
                <option value="">{labels.noImage}</option>
                {assets.map((asset) => (
                  <option key={asset.id} value={asset.id}>
                    {asset.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-wrap gap-2">
              {PLATFORMS.map((platform) =>
                isPlatformAvailable(platform) ? (
                  <label
                    key={platform}
                    className="cursor-pointer rounded-full border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 has-[:checked]:border-indigo-600 has-[:checked]:bg-indigo-600 has-[:checked]:text-white"
                  >
                    <input
                      type="checkbox"
                      name="platforms"
                      value={platform}
                      defaultChecked={selected.includes(platform)}
                      className="sr-only"
                    />
                    {PLATFORM_LABELS[platform]}
                  </label>
                ) : (
                  <span
                    key={platform}
                    className="cursor-not-allowed rounded-full border border-slate-100 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-400"
                  >
                    {PLATFORM_LABELS[platform]} · Bientôt disponible
                  </span>
                ),
              )}
            </div>
            <button type="submit" className="btn-dark btn-sm">
              {labels.save}
            </button>
          </form>
          <form action={deletePostAction}>
            <input type="hidden" name="id" value={post.id} />
            <input type="hidden" name="next" value="/app/calendar" />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-600 hover:text-rose-700"
            >
              <Icon name="trash" className="h-3.5 w-3.5" />
              {labels.delete}
            </button>
          </form>
        </div>
      </details>
    </div>
  );
}
