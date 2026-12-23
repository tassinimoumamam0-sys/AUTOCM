import type { Metadata } from "next";
import { requireOnboarded } from "@/lib/auth";
import { getAsset, getSettings, getUserApiKeys } from "@/lib/data";
import { getDict } from "@/lib/i18n";
import { PLATFORMS } from "@/lib/types";
import { Banner, PageHeader } from "@/components/bits";
import { Icon } from "@/components/icons";
import { saveApiKeysAction, saveSettingsAction, toggleAgentPauseAction } from "../actions";
import { previewVideoSpec } from "@/lib/agents-bridge";
import type { TranslationKey } from "@/lib/dictionaries";

const IMAGE_STYLES = ["photorealiste", "illustration", "cinematique", "minimaliste", "vibrant", "aquarelle"];
const DURATION_PRESETS = [15, 30, 60, 90, 180, 300];

export const metadata: Metadata = { title: "Réglages de l'agent" };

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

const DAYS = [
  { value: "1", fr: "Lundi", en: "Monday" },
  { value: "2", fr: "Mardi", en: "Tuesday" },
  { value: "3", fr: "Mercredi", en: "Wednesday" },
  { value: "4", fr: "Jeudi", en: "Thursday" },
  { value: "5", fr: "Vendredi", en: "Friday" },
  { value: "6", fr: "Samedi", en: "Saturday" },
  { value: "7", fr: "Dimanche", en: "Sunday" },
];

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; error?: string; keys?: string }>;
}) {
  const params = await searchParams;
  const user = await requireOnboarded();
  const settings = (await getSettings(user.id))!;
  const apiKeys = await getUserApiKeys(user.id);
  const avatarAsset = settings.avatar_asset_id ? await getAsset(user.id, settings.avatar_asset_id) : null;
  const { locale, t } = await getDict();
  const paused = settings.agent_paused === 1;
  const selectedDays = settings.allowed_days.split(",");

  return (
    <div className="space-y-5">
      <PageHeader
        title={t("settings.title")}
        subtitle={t("settings.sub")}
        actions={
          <form action={toggleAgentPauseAction}>
            <input type="hidden" name="next" value="/app/settings" />
            <button type="submit" className={paused ? "btn-primary" : "btn-ghost"}>
              <Icon name={paused ? "play" : "pause"} className="h-4 w-4" />
              {paused ? t("common.resume") : t("common.pause")}
            </button>
          </form>
        }
      />
      {params.saved && <Banner tone="success">{t("settings.saved")}</Banner>}
      {params.keys && <Banner tone="success">{t("keys.saved")}</Banner>}
      {params.error === "missing" && <Banner tone="error">Le nom de la marque et l&apos;activité sont obligatoires.</Banner>}
      {params.error === "avatar_type" && (
        <Banner tone="error">Avatar refusé : choisissez une image JPG, PNG ou WebP.</Banner>
      )}
      {params.error === "avatar_size" && (
        <Banner tone="error">Avatar trop lourd : 2 Mo maximum.</Banner>
      )}
      <Banner tone={paused ? "warning" : "success"}>
        {paused ? t("settings.pause_hint") : "L'agent est actif. Il génère et publie selon vos horaires."}
      </Banner>
      {settings.dry_run === 1 && (
        <Banner tone="warning">
          {t("settings.dry_run_on")} : le pipeline des 9 agents tourne, mais aucune publication réelle n&apos;est envoyée.
        </Banner>
      )}

      <form action={saveSettingsAction} className="space-y-4">
        <section className="card">
          <h2 className="text-sm font-semibold text-slate-900">{t("settings.general")}</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Field name="brand_name" label={t("field.brand_name")} defaultValue={settings.brand_name} required />
            <Field name="activity" label={t("field.activity")} defaultValue={settings.activity} required />
            <Field name="website" label={t("field.website")} defaultValue={settings.website} />
            <Field name="audience" label={t("field.audience")} defaultValue={settings.audience} />
          </div>
          <div className="mt-4">
            <label className="label" htmlFor="description">
              {t("field.description")}
            </label>
            <textarea id="description" name="description" rows={4} defaultValue={settings.description} className="textarea" />
            <p className="hint">L&apos;agent n&apos;utilise que ces informations. Il n&apos;invente aucun fait.</p>
          </div>
        </section>

        <section className="card" id="avatar">
          <h2 className="text-sm font-semibold text-slate-900">{t("field.avatar")}</h2>
          <p className="mt-1 text-xs text-slate-500">{t("field.avatar_hint")}</p>
          <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-start">
            {avatarAsset && avatarAsset.mime.startsWith("image/") && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={`/api/assets/${avatarAsset.id}`}
                alt="Avatar"
                className="h-24 w-24 shrink-0 rounded-2xl border border-slate-200 object-cover"
              />
            )}
            <div className="flex-1 space-y-3">
              <div>
                <label className="label" htmlFor="avatar_prompt">
                  {t("field.avatar_prompt")}
                </label>
                <textarea
                  id="avatar_prompt"
                  name="avatar_prompt"
                  rows={3}
                  defaultValue={settings.avatar_prompt}
                  className="textarea"
                  placeholder="Ex. : une femme souriante aux cheveux courts, veste bleue, style moderne."
                />
              </div>
              <div>
                <label className="label" htmlFor="avatar_file">
                  {t("field.avatar_file")}
                </label>
                <input
                  id="avatar_file"
                  name="avatar_file"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="block w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-indigo-50 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-indigo-700"
                />
                <p className="hint">JPG, PNG ou WebP, 2 Mo maximum.</p>
              </div>
              {avatarAsset && (
                <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-600">
                  <input type="checkbox" name="clear_avatar" className="h-4 w-4 accent-indigo-600" />
                  {t("field.clear_avatar")}
                </label>
              )}
            </div>
          </div>
        </section>

        <section className="card">
          <h2 className="text-sm font-semibold text-slate-900">{t("settings.voice")}</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <div>
              <label className="label" htmlFor="tone">
                {t("field.tone")}
              </label>
              <select id="tone" name="tone" defaultValue={settings.tone} className="select">
                <option value="professionnel">{t("field.professional")}</option>
                <option value="amical">{t("field.friendly")}</option>
                <option value="humoristique">{t("field.humorous")}</option>
                <option value="premium">{t("field.premium")}</option>
              </select>
            </div>
            <div>
              <label className="label" htmlFor="language">
                {t("field.language")}
              </label>
              <select id="language" name="language" defaultValue={settings.language} className="select">
                <option value="fr">Français</option>
                <option value="en">English</option>
              </select>
            </div>
            <div>
              <label className="label" htmlFor="post_length">
                {t("field.post_length")}
              </label>
              <select id="post_length" name="post_length" defaultValue={settings.post_length} className="select">
                <option value="court">{t("field.low")}</option>
                <option value="moyen">{t("field.medium")}</option>
                <option value="long">{t("field.long")}</option>
              </select>
            </div>
          </div>
          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <Check name="emojis" label={t("field.emojis")} checked={settings.emojis === 1} />
            <Check name="hashtags" label={t("field.hashtags")} checked={settings.hashtags === 1} />
          </div>
        </section>

        <section className="card">
          <h2 className="text-sm font-semibold text-slate-900">{t("settings.content")}</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="topics">
                {t("field.topics")}
              </label>
              <textarea id="topics" name="topics" rows={3} defaultValue={settings.topics} className="textarea" />
            </div>
            <div>
              <label className="label" htmlFor="banned_words">
                {t("field.banned_words")}
              </label>
              <textarea
                id="banned_words"
                name="banned_words"
                rows={3}
                defaultValue={settings.banned_words}
                className="textarea"
              />
            </div>
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="goal">
                {t("field.goal")}
              </label>
              <select id="goal" name="goal" defaultValue={settings.goal} className="select">
                <option value="notoriete">{t("field.awareness")}</option>
                <option value="ventes">{t("field.sales")}</option>
                <option value="abonnes">{t("field.followers")}</option>
                <option value="engagement">{t("field.engagement")}</option>
              </select>
            </div>
            <div>
              <label className="label" htmlFor="content_type">
                {t("field.content_type")}
              </label>
              <select id="content_type" name="content_type" defaultValue={settings.content_type} className="select">
                <option value="texte">{t("field.text")}</option>
                <option value="photos">{t("field.photos")}</option>
                <option value="both">{t("field.both")}</option>
              </select>
            </div>
          </div>
          <div className="mt-4">
            <span className="label">{t("field.mix")}</span>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <NumberField name="mix_educational" label={t("field.educational")} value={settings.mix_educational} />
              <NumberField name="mix_entertaining" label={t("field.entertaining")} value={settings.mix_entertaining} />
              <NumberField name="mix_promotional" label={t("field.promotional")} value={settings.mix_promotional} />
              <NumberField name="mix_behind" label={t("field.behind")} value={settings.mix_behind} />
            </div>
          </div>
        </section>

        <section className="card">
          <h2 className="text-sm font-semibold text-slate-900">{t("settings.frequency")}</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <div>
              <label className="label" htmlFor="auto_posts_per_day">
                {t("field.auto_posts_per_day")}
              </label>
              <input
                id="auto_posts_per_day"
                name="auto_posts_per_day"
                type="number"
                min={0}
                max={20}
                defaultValue={settings.auto_posts_per_day}
                className="input"
              />
            </div>
            <div>
              <label className="label" htmlFor="review_posts_per_day">
                {t("field.review_posts_per_day")}
              </label>
              <input
                id="review_posts_per_day"
                name="review_posts_per_day"
                type="number"
                min={0}
                max={20}
                defaultValue={settings.review_posts_per_day}
                className="input"
              />
            </div>
            <div>
              <label className="label" htmlFor="preferred_times">
                {t("field.times")}
              </label>
              <input
                id="preferred_times"
                name="preferred_times"
                defaultValue={settings.preferred_times}
                className="input"
                placeholder="09:00, 18:00"
              />
            </div>
            <div>
              <label className="label" htmlFor="timezone">
                {t("field.timezone")}
              </label>
              <select id="timezone" name="timezone" defaultValue={settings.timezone} className="select">
                {TIMEZONES.map((zone) => (
                  <option key={zone} value={zone}>
                    {zone}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="mt-4">
            <span className="label">{t("field.days")}</span>
            <div className="flex flex-wrap gap-2">
              {DAYS.map((day) => (
                <label
                  key={day.value}
                  className="cursor-pointer rounded-full border border-slate-200 px-3.5 py-1.5 text-xs font-semibold text-slate-600 has-[:checked]:border-indigo-600 has-[:checked]:bg-indigo-600 has-[:checked]:text-white"
                >
                  <input
                    type="checkbox"
                    name="days"
                    value={day.value}
                    defaultChecked={selectedDays.includes(day.value)}
                    className="sr-only"
                  />
                  {locale === "fr" ? day.fr : day.en}
                </label>
              ))}
            </div>
          </div>
          <p className="mt-3 text-xs text-slate-500">
            {t("settings.quota_note")} ({PLATFORMS.length} réseaux, {t("settings.timezone_note")})
          </p>
        </section>

        <section className="card">
          <h2 className="text-sm font-semibold text-slate-900">{t("settings.replies")}</h2>
          <div className="mt-4 space-y-4">
            <div>
              <label className="label" htmlFor="reply_rules">
                {t("field.reply_rules")}
              </label>
              <textarea id="reply_rules" name="reply_rules" rows={4} defaultValue={settings.reply_rules} className="textarea" />
            </div>
            <div>
              <label className="label" htmlFor="escalation_cases">
                {t("field.escalation")}
              </label>
              <textarea
                id="escalation_cases"
                name="escalation_cases"
                rows={3}
                defaultValue={settings.escalation_cases}
                className="textarea"
              />
              <p className="hint">
                Ces cas ne reçoivent jamais de réponse publique. L&apos;agent crée une alerte dans la boîte de
                réception et, si configuré, envoie un email.
              </p>
            </div>
          </div>
        </section>

        <section className="card" id="agents">
          <h2 className="text-sm font-semibold text-slate-900">{t("settings.agents")}</h2>
          <p className="mt-1 text-xs text-slate-500">{t("settings.agents_hint")}</p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="video_duration">
                {t("field.video_duration")}
              </label>
              <input
                id="video_duration"
                name="video_duration"
                type="number"
                min={5}
                max={600}
                step={5}
                list="video-duration-presets"
                defaultValue={settings.video_duration}
                className="input"
              />
              <datalist id="video-duration-presets">
                {DURATION_PRESETS.map((value) => (
                  <option key={value} value={value} />
                ))}
              </datalist>
              <p className="hint">{t("field.video_duration_hint")}</p>
            </div>
            <div>
              <label className="label" htmlFor="video_aspect">
                {t("field.video_aspect")}
              </label>
              <select id="video_aspect" name="video_aspect" defaultValue={settings.video_aspect} className="select">
                <option value="9:16">{t("field.vertical")}</option>
                <option value="16:9">{t("field.horizontal")}</option>
              </select>
              <p className="hint">
                Rendu actuel : {previewVideoSpec(settings).durationSeconds} s · {previewVideoSpec(settings).width}×
                {previewVideoSpec(settings).height}
              </p>
            </div>
            <div>
              <label className="label" htmlFor="image_count">
                {t("field.image_count")}
              </label>
              <input
                id="image_count"
                name="image_count"
                type="number"
                min={1}
                max={10}
                defaultValue={settings.image_count}
                className="input"
              />
              <p className="hint">{t("field.image_count_hint")}</p>
            </div>
            <div>
              <label className="label" htmlFor="image_style">
                {t("field.image_style")}
              </label>
              <select id="image_style" name="image_style" defaultValue={settings.image_style} className="select">
                {IMAGE_STYLES.map((style) => (
                  <option key={style} value={style}>
                    {t(`style.${style}` as TranslationKey)}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="mt-4">
            <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-amber-200 bg-amber-50/60 p-3.5 text-sm has-[:checked]:border-amber-400">
              <input
                type="checkbox"
                name="dry_run"
                defaultChecked={settings.dry_run === 1}
                className="mt-1 h-4 w-4 accent-amber-600"
              />
              <span>
                <span className="block font-semibold text-slate-900">{t("field.dry_run")}</span>
                <span className="mt-0.5 block text-xs text-slate-500">{t("field.dry_run_hint")}</span>
              </span>
            </label>
            <input type="hidden" name="dry_run_present" value="1" />
          </div>
        </section>

        <section className="card">
          <h2 className="text-sm font-semibold text-slate-900">{t("settings.automation")}</h2>
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            {[
              { value: "auto", label: t("field.auto"), desc: "Publication directe aux horaires prévus." },
              { value: "validation", label: t("field.validation"), desc: "Chaque post attend votre accord." },
            ].map((item) => (
              <label
                key={item.value}
                className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 p-3.5 text-sm has-[:checked]:border-indigo-500 has-[:checked]:bg-indigo-50/60"
              >
                <input
                  type="radio"
                  name="mode"
                  value={item.value}
                  defaultChecked={settings.mode === item.value}
                  className="mt-1 accent-indigo-600"
                />
                <span>
                  <span className="block font-semibold text-slate-900">{item.label}</span>
                  <span className="mt-0.5 block text-xs text-slate-500">{item.desc}</span>
                </span>
              </label>
            ))}
          </div>
          <div className="mt-4">
            <Check name="notify_email" label={t("field.notify")} checked={settings.notify_email === 1} />
          </div>
        </section>

        <div className="sticky bottom-20 z-10 flex justify-end md:bottom-4">
          <button type="submit" className="btn-primary shadow-lg shadow-indigo-600/20">
            <Icon name="check" className="h-4 w-4" />
            {t("common.save")}
          </button>
        </div>
      </form>

      <form action={saveApiKeysAction} id="cles-api" className="card space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">{t("keys.title")}</h2>
          <p className="mt-1 text-xs text-slate-500">{t("keys.desc")}</p>
        </div>
        <div>
          <div className="flex items-center justify-between gap-2">
            <label className="label" htmlFor="gemini_api_key">
              {t("keys.gemini")}
            </label>
            <span className={apiKeys.gemini ? "badge-green" : "badge-slate"}>
              {apiKeys.gemini ? t("keys.configured") : t("keys.missing")}
            </span>
          </div>
          <input
            id="gemini_api_key"
            name="gemini_api_key"
            type="password"
            autoComplete="off"
            spellCheck={false}
            placeholder={apiKeys.gemini ? "••••••••••••••••" : "AIza..."}
            className="input"
          />
          <p className="hint">{t("keys.gemini_hint")}</p>
          {apiKeys.gemini && (
            <label className="mt-2 flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-600">
              <input type="checkbox" name="clear_gemini_api_key" className="h-4 w-4 accent-indigo-600" />
              {t("keys.clear")}
            </label>
          )}
        </div>
        <div>
          <div className="flex items-center justify-between gap-2">
            <label className="label" htmlFor="pixabay_api_key">
              {t("keys.pixabay")}
            </label>
            <span className={apiKeys.pixabay ? "badge-green" : "badge-slate"}>
              {apiKeys.pixabay ? t("keys.configured") : t("keys.missing")}
            </span>
          </div>
          <input
            id="pixabay_api_key"
            name="pixabay_api_key"
            type="password"
            autoComplete="off"
            spellCheck={false}
            placeholder={apiKeys.pixabay ? "••••••••••••••••" : "12345678-..."}
            className="input"
          />
          <p className="hint">{t("keys.pixabay_hint")}</p>
          {apiKeys.pixabay && (
            <label className="mt-2 flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-600">
              <input type="checkbox" name="clear_pixabay_api_key" className="h-4 w-4 accent-indigo-600" />
              {t("keys.clear")}
            </label>
          )}
        </div>
        <div className="flex justify-end">
          <button type="submit" className="btn-primary">
            <Icon name="check" className="h-4 w-4" />
            {t("common.save")}
          </button>
        </div>
      </form>
    </div>
  );
}

function Field({
  name,
  label,
  defaultValue,
  required,
}: {
  name: string;
  label: string;
  defaultValue?: string;
  required?: boolean;
}) {
  return (
    <div>
      <label className="label" htmlFor={name}>
        {label}
      </label>
      <input id={name} name={name} defaultValue={defaultValue} required={required} className="input" />
    </div>
  );
}

function NumberField({ name, label, value }: { name: string; label: string; value: number }) {
  return (
    <div>
      <label className="mb-1 block text-[11px] font-medium text-slate-500" htmlFor={name}>
        {label}
      </label>
      <div className="flex items-center rounded-xl border border-slate-300 bg-white px-2">
        <input
          id={name}
          name={name}
          type="number"
          min={0}
          max={100}
          step={5}
          defaultValue={value}
          className="w-full border-0 bg-transparent py-2 text-sm font-semibold text-slate-900 outline-none"
        />
        <span className="text-xs text-slate-400">%</span>
      </div>
    </div>
  );
}

function Check({ name, label, checked }: { name: string; label: string; checked: boolean }) {
  return (
    <label className="flex flex-1 cursor-pointer items-center justify-between rounded-xl border border-slate-200 px-4 py-3 text-sm font-medium text-slate-700">
      {label}
      <input type="checkbox" name={name} defaultChecked={checked} className="h-4 w-4 accent-indigo-600" />
    </label>
  );
}
