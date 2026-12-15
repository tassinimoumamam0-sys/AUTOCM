import type { Metadata } from "next";
import { requireOnboarded } from "@/lib/auth";
import { getAssets } from "@/lib/data";
import { getDict } from "@/lib/i18n";
import { Banner, Empty, PageHeader } from "@/components/bits";
import { Icon } from "@/components/icons";
import { deleteAssetAction, uploadAssetAction } from "../actions";

export const metadata: Metadata = { title: "Bibliothèque" };

export default async function LibraryPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  const params = await searchParams;
  const user = await requireOnboarded();
  const { t } = await getDict();
  const assets = await getAssets(user.id);

  return (
    <div className="space-y-5">
      <PageHeader title={t("lib.title")} subtitle={t("lib.sub")} />
      {params.saved && <Banner tone="success">{t("common.saved")}</Banner>}
      {params.error === "size" && (
        <Banner tone="error">Fichier trop lourd : 2 Mo maximum pour une image, 3 Mo pour une vidéo.</Banner>
      )}
      {params.error === "type" && (
        <Banner tone="error">
          Choisissez une image (JPG, PNG, WebP, SVG) ou une vidéo (MP4, MOV, WebM).
        </Banner>
      )}
      {params.error === "file" && <Banner tone="error">Sélectionnez un fichier.</Banner>}

      <section className="card">
        <h2 className="text-sm font-semibold text-slate-900">{t("lib.upload")}</h2>
        <p className="mt-1 text-xs text-slate-500">
          Images : 2 Mo maximum. Vidéos YouTube : MP4, MOV ou WebM, 3 Mo maximum.
        </p>
        <form action={uploadAssetAction} className="mt-4 grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <div>
            <label className="label" htmlFor="name">
              {t("lib.name")}
            </label>
            <input id="name" name="name" className="input" placeholder="Logo principal" />
          </div>
          <div>
            <label className="label" htmlFor="file">
              {t("lib.file")}
            </label>
            <input
              id="file"
              name="file"
              type="file"
              accept="image/*,video/mp4,video/quicktime,video/webm"
              required
              className="block w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-indigo-50 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-indigo-700"
            />
          </div>
          <button type="submit" className="btn-primary">
            <Icon name="plus" className="h-4 w-4" />
            {t("common.add")}
          </button>
        </form>
      </section>

      {assets.length === 0 ? (
        <Empty icon="library" title={t("lib.empty")} body="JPG, PNG, WebP ou SVG (2 Mo) et vidéos MP4, MOV ou WebM (3 Mo)." />
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {assets.map((asset) => (
            <div key={asset.id} className="group overflow-hidden rounded-2xl border border-slate-200 bg-white">
              <div className="aspect-square bg-slate-100">
                {asset.mime.startsWith("video/") ? (
                  <video src={`/api/assets/${asset.id}`} controls preload="metadata" className="h-full w-full object-cover" />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={`/api/assets/${asset.id}`} alt={asset.name} className="h-full w-full object-cover" />
                )}
              </div>
              <div className="flex items-center justify-between gap-2 p-2.5">
                <p className="truncate text-xs font-medium text-slate-700">{asset.name}</p>
                <form action={deleteAssetAction}>
                  <input type="hidden" name="id" value={asset.id} />
                  <button
                    type="submit"
                    className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    aria-label={t("lib.delete")}
                  >
                    <Icon name="trash" className="h-3.5 w-3.5" />
                  </button>
                </form>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
