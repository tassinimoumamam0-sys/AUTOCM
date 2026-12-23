"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import { translate, type TranslationKey } from "@/lib/dictionaries";
import type { Locale } from "@/lib/types";
import type { SettingsInput } from "@/lib/defaults";
import { Icon } from "@/components/icons";
import { saveOnboarding } from "./actions";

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

export function OnboardingWizard({
  locale,
  defaults,
  error,
}: {
  locale: Locale;
  defaults: SettingsInput;
  error?: string;
}) {
  const t = (key: TranslationKey) => translate(locale, key);
  const [step, setStep] = useState(0);
  const [mix, setMix] = useState({
    educational: defaults.mix_educational,
    entertaining: defaults.mix_entertaining,
    promotional: defaults.mix_promotional,
    behind: defaults.mix_behind,
  });
  const total = mix.educational + mix.entertaining + mix.promotional + mix.behind;

  const steps = [
    t("onb.s1"),
    t("onb.s2"),
    t("onb.s3"),
    t("onb.s4"),
    t("onb.s5"),
    t("onb.s6"),
    t("onb.s7"),
  ];

  const days = [
    { value: "1", label: locale === "fr" ? "Lun" : "Mon" },
    { value: "2", label: locale === "fr" ? "Mar" : "Tue" },
    { value: "3", label: locale === "fr" ? "Mer" : "Wed" },
    { value: "4", label: locale === "fr" ? "Jeu" : "Thu" },
    { value: "5", label: locale === "fr" ? "Ven" : "Fri" },
    { value: "6", label: locale === "fr" ? "Sam" : "Sat" },
    { value: "7", label: locale === "fr" ? "Dim" : "Sun" },
  ];

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    if (step < 6) {
      event.preventDefault();
      setStep((current) => Math.min(6, current + 1));
    }
  }

  const tones = [
    { value: "professionnel", label: t("field.professional"), desc: "Clair, fiable, sans jargon." },
    { value: "amical", label: t("field.friendly"), desc: "Proche, chaleureux, accessible." },
    { value: "humoristique", label: t("field.humorous"), desc: "Léger, avec une pointe d'humour." },
    { value: "premium", label: t("field.premium"), desc: "Sobre, soigné, haut de gamme." },
  ];

  return (
    <form action={saveOnboarding} onSubmit={handleSubmit} className="space-y-5">
      <div className="card">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
            {t("onb.step")} {step + 1} {t("onb.of")} 7
          </p>
          <p className="text-sm font-semibold text-slate-900">{steps[step]}</p>
        </div>
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100">
          <div
            className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-cyan-500 transition-all duration-300"
            style={{ width: `${((step + 1) / 7) * 100}%` }}
          />
        </div>
        <div className="mt-3 hidden gap-1 sm:flex">
          {steps.map((label, index) => (
            <button
              key={label}
              type="button"
              onClick={() => setStep(index)}
              className={`flex-1 truncate rounded-lg px-2 py-1 text-left text-[10px] font-medium ${
                index === step ? "bg-indigo-50 text-indigo-700" : "text-slate-400 hover:bg-slate-50"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {error === "missing" && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          Le nom de la marque et l&apos;activité sont obligatoires.
        </div>
      )}
      {error === "avatar_type" && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          Avatar refusé : choisissez une image JPG, PNG ou WebP.
        </div>
      )}
      {error === "avatar_size" && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          Avatar trop lourd : 2 Mo maximum.
        </div>
      )}

      <div className="card space-y-5">
        <div className={step === 0 ? "space-y-5" : "hidden"}>
          <Field label={t("field.brand_name")} name="brand_name" defaultValue={defaults.brand_name} required placeholder="Atelier Lumen" />
          <Field label={t("field.activity")} name="activity" defaultValue={defaults.activity} required placeholder="Fabrication de luminaires sur mesure" />
          <div>
            <label className="label" htmlFor="description">
              {t("field.description")}
            </label>
            <textarea
              id="description"
              name="description"
              defaultValue={defaults.description}
              className="textarea"
              rows={4}
              placeholder="Ce que vous faites, pour qui, et ce qui vous distingue. L'agent s'appuie uniquement sur ces informations."
            />
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label={t("field.website")} name="website" defaultValue={defaults.website} placeholder="https://exemple.com" type="url" />
            <Field label={t("field.audience")} name="audience" defaultValue={defaults.audience} placeholder="Architectes et particuliers exigeants" />
          </div>
          <div className="rounded-xl border border-slate-200 p-4">
            <p className="text-sm font-semibold text-slate-900">{t("field.avatar")}</p>
            <p className="mt-0.5 text-xs text-slate-500">{t("field.avatar_hint")}</p>
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="avatar_prompt">
                  {t("field.avatar_prompt")}
                </label>
                <textarea
                  id="avatar_prompt"
                  name="avatar_prompt"
                  defaultValue={defaults.avatar_prompt}
                  className="textarea"
                  rows={2}
                  placeholder="Ex. : une femme souriante aux cheveux courts, veste bleue."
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
            </div>
          </div>
        </div>

        <div className={step === 1 ? "space-y-5" : "hidden"}>
          <div>
            <span className="label">{t("field.tone")}</span>
            <div className="grid gap-2 sm:grid-cols-2">
              {tones.map((tone) => (
                <label
                  key={tone.value}
                  className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 p-3.5 text-sm has-[:checked]:border-indigo-500 has-[:checked]:bg-indigo-50/60"
                >
                  <input
                    type="radio"
                    name="tone"
                    value={tone.value}
                    defaultChecked={defaults.tone === tone.value}
                    className="mt-1 accent-indigo-600"
                  />
                  <span>
                    <span className="block font-semibold text-slate-900">{tone.label}</span>
                    <span className="mt-0.5 block text-xs text-slate-500">{tone.desc}</span>
                  </span>
                </label>
              ))}
            </div>
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="language">
                {t("field.language")}
              </label>
              <select id="language" name="language" defaultValue={defaults.language} className="select">
                <option value="fr">Français</option>
                <option value="en">English</option>
              </select>
            </div>
            <div>
              <label className="label" htmlFor="post_length">
                {t("field.post_length")}
              </label>
              <select id="post_length" name="post_length" defaultValue={defaults.post_length} className="select">
                <option value="court">{t("field.low")}</option>
                <option value="moyen">{t("field.medium")}</option>
                <option value="long">{t("field.long")}</option>
              </select>
            </div>
          </div>
          <div className="space-y-2">
            <Toggle name="emojis" label={t("field.emojis")} defaultChecked={defaults.emojis === 1} />
            <Toggle name="hashtags" label={t("field.hashtags")} defaultChecked={defaults.hashtags === 1} />
          </div>
        </div>

        <div className={step === 2 ? "space-y-5" : "hidden"}>
          <div>
            <label className="label" htmlFor="topics">
              {t("field.topics")}
            </label>
            <textarea
              id="topics"
              name="topics"
              defaultValue={defaults.topics}
              className="textarea"
              rows={3}
              placeholder="Design, matériaux durables, conseils d'entretien, coulisses de l'atelier"
            />
            <p className="hint">Séparez les sujets par des virgules. L&apos;agent les alternera selon votre répartition.</p>
          </div>
          <div>
            <label className="label" htmlFor="banned_words">
              {t("field.banned_words")}
            </label>
            <textarea
              id="banned_words"
              name="banned_words"
              defaultValue={defaults.banned_words}
              className="textarea"
              rows={2}
              placeholder="Pas cher, promo, gratuit…"
            />
            <p className="hint">Ces mots sont retirés des textes générés.</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs leading-relaxed text-slate-600">
            <strong className="text-slate-900">Règle de sécurité intégrée :</strong> l&apos;agent n&apos;invente
            jamais de prix, de date, de promotion, de chiffre ni de fait sur votre entreprise. Il s&apos;appuie
            uniquement sur votre fiche de marque.
          </div>
        </div>

        <div className={step === 3 ? "space-y-5" : "hidden"}>
          <div>
            <label className="label" htmlFor="goal">
              {t("field.goal")}
            </label>
            <select id="goal" name="goal" defaultValue={defaults.goal} className="select">
              <option value="notoriete">{t("field.awareness")}</option>
              <option value="ventes">{t("field.sales")}</option>
              <option value="abonnes">{t("field.followers")}</option>
              <option value="engagement">{t("field.engagement")}</option>
            </select>
          </div>
          <div>
            <span className="label">{t("field.mix")}</span>
            <div className="space-y-3">
              {[
                { key: "educational" as const, label: t("field.educational"), name: "mix_educational" },
                { key: "entertaining" as const, label: t("field.entertaining"), name: "mix_entertaining" },
                { key: "promotional" as const, label: t("field.promotional"), name: "mix_promotional" },
                { key: "behind" as const, label: t("field.behind"), name: "mix_behind" },
              ].map((item) => (
                <div key={item.key} className="flex items-center gap-3">
                  <span className="w-28 text-sm text-slate-600">{item.label}</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    name={item.name}
                    value={mix[item.key]}
                    onChange={(event) =>
                      setMix((current) => ({ ...current, [item.key]: Number(event.target.value) }))
                    }
                    className="h-1.5 flex-1 accent-indigo-600"
                  />
                  <span className="w-12 text-right text-sm font-semibold text-slate-900">{mix[item.key]}%</span>
                </div>
              ))}
            </div>
            <p className={`hint ${total === 100 ? "text-emerald-600" : "text-amber-600"}`}>
              {total === 100 ? "Répartition équilibrée." : `${t("onb.mix_warning")} (${total}%)`}
            </p>
          </div>
          <div>
            <span className="label">{t("field.content_type")}</span>
            <div className="grid grid-cols-3 gap-2">
              {[
                { value: "texte", label: t("field.text") },
                { value: "photos", label: t("field.photos") },
                { value: "both", label: t("field.both") },
              ].map((item) => (
                <label
                  key={item.value}
                  className="cursor-pointer rounded-xl border border-slate-200 px-2 py-3 text-center text-xs font-medium text-slate-600 has-[:checked]:border-indigo-500 has-[:checked]:bg-indigo-50 has-[:checked]:text-indigo-700"
                >
                  <input
                    type="radio"
                    name="content_type"
                    value={item.value}
                    defaultChecked={defaults.content_type === item.value}
                    className="sr-only"
                  />
                  {item.label}
                </label>
              ))}
            </div>
          </div>
        </div>

        <div className={step === 4 ? "space-y-5" : "hidden"}>
          <div className="grid gap-5 sm:grid-cols-2">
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
                defaultValue={defaults.auto_posts_per_day}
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
                defaultValue={defaults.review_posts_per_day}
                className="input"
              />
              <p className="hint">L'agent publie seul, puis vous demande votre avis. Maximum 20 par jour au total.</p>
            </div>
            <div>
              <label className="label" htmlFor="preferred_times">
                {t("field.times")}
              </label>
              <input
                id="preferred_times"
                name="preferred_times"
                defaultValue={defaults.preferred_times}
                placeholder="09:00, 12:30, 18:00"
                className="input"
              />
              <p className="hint">Format 24 h, séparés par des virgules.</p>
            </div>
          </div>
          <div>
            <span className="label">{t("field.days")}</span>
            <div className="flex flex-wrap gap-2">
              {days.map((day) => (
                <label
                  key={day.value}
                  className="cursor-pointer rounded-full border border-slate-200 px-3.5 py-1.5 text-xs font-semibold text-slate-600 has-[:checked]:border-indigo-600 has-[:checked]:bg-indigo-600 has-[:checked]:text-white"
                >
                  <input
                    type="checkbox"
                    name="days"
                    value={day.value}
                    defaultChecked={defaults.allowed_days.split(",").includes(day.value)}
                    className="sr-only"
                  />
                  {day.label}
                </label>
              ))}
            </div>
          </div>
          <div>
            <label className="label" htmlFor="timezone">
              {t("field.timezone")}
            </label>
            <select id="timezone" name="timezone" defaultValue={defaults.timezone} className="select">
              {TIMEZONES.map((zone) => (
                <option key={zone} value={zone}>
                  {zone}
                </option>
              ))}
            </select>
          </div>
          <p className="rounded-xl bg-slate-50 p-3 text-xs text-slate-500">{t("onb.quota_note")}</p>
        </div>

        <div className={step === 5 ? "space-y-5" : "hidden"}>
          <div>
            <label className="label" htmlFor="reply_rules">
              {t("field.reply_rules")}
            </label>
            <textarea
              id="reply_rules"
              name="reply_rules"
              defaultValue={defaults.reply_rules}
              className="textarea"
              rows={4}
            />
            <p className="hint">L&apos;agent applique ces règles aux cas simples uniquement.</p>
          </div>
          <div>
            <label className="label" htmlFor="escalation_cases">
              {t("field.escalation")}
            </label>
            <textarea
              id="escalation_cases"
              name="escalation_cases"
              defaultValue={defaults.escalation_cases}
              className="textarea"
              rows={3}
            />
            <p className="hint">
              Toujours en attente : promotions et prix, plaintes graves, politique, juridique, sensible,
              prises de position et doute.
            </p>
          </div>
          <div>
            <span className="label">{t("field.mode")}</span>
            <div className="grid gap-2 sm:grid-cols-2">
              {[
                { value: "auto", label: t("field.auto"), desc: "L'agent publie seul aux horaires prévus." },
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
                    defaultChecked={defaults.mode === item.value}
                    className="mt-1 accent-indigo-600"
                  />
                  <span>
                    <span className="block font-semibold text-slate-900">{item.label}</span>
                    <span className="mt-0.5 block text-xs text-slate-500">{item.desc}</span>
                  </span>
                </label>
              ))}
            </div>
          </div>
        </div>

        <div className={step === 6 ? "space-y-5" : "hidden"}>
          <div>
            <h3 className="font-semibold text-slate-900">{t("onb.review")}</h3>
            <p className="mt-1 text-sm text-slate-500">{t("onb.review_hint")}</p>
          </div>
          <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
            {[
              "Un agent dédié à votre marque, avec votre ton et vos sujets.",
              "Des publications générées chaque jour, sans relance.",
              "Les cas sensibles mis en attente, jamais de réponse publique.",
              "Un journal complet de chaque action.",
            ].map((item) => (
              <p key={item} className="flex items-start gap-2">
                <Icon name="check" className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                {item}
              </p>
            ))}
          </div>
          <Toggle name="notify_email" label={t("field.notify")} defaultChecked={defaults.notify_email === 1} />
        </div>
      </div>

      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => setStep((current) => Math.max(0, current - 1))}
          disabled={step === 0}
          className="btn-ghost disabled:invisible"
        >
          {t("common.back")}
        </button>
        {step < 6 ? (
          <button type="button" onClick={() => setStep((current) => Math.min(6, current + 1))} className="btn-primary">
            {t("common.next")}
            <Icon name="arrow" className="h-4 w-4" />
          </button>
        ) : (
          <button type="submit" className="btn-primary px-6">
            <Icon name="sparkles" className="h-4 w-4" />
            {t("onb.finish")}
          </button>
        )}
      </div>
    </form>
  );
}

function Field({
  label,
  name,
  defaultValue,
  placeholder,
  required,
  type = "text",
}: {
  label: string;
  name: string;
  defaultValue?: string;
  placeholder?: string;
  required?: boolean;
  type?: string;
}) {
  return (
    <div>
      <label className="label" htmlFor={name}>
        {label}
      </label>
      <input
        id={name}
        name={name}
        type={type}
        required={required}
        defaultValue={defaultValue}
        placeholder={placeholder}
        className="input"
      />
    </div>
  );
}

function Toggle({
  name,
  label,
  defaultChecked,
}: {
  name: string;
  label: string;
  defaultChecked?: boolean;
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 px-4 py-3">
      <span className="text-sm font-medium text-slate-700">{label}</span>
      <input
        type="checkbox"
        name={name}
        defaultChecked={defaultChecked}
        className="h-4 w-4 rounded border-slate-300 accent-indigo-600"
      />
    </label>
  );
}
