import Link from "next/link";
import type { Metadata } from "next";
import { Logo } from "@/components/logo";
import { Icon, type IconName } from "@/components/icons";
import { getSessionUser } from "@/lib/auth";
import { getDict } from "@/lib/i18n";

export const metadata: Metadata = {
  title: "AutoCM — Votre community manager IA autonome",
};

export default async function HomePage() {
  const { t } = await getDict();
  const user = await getSessionUser();
  const appHref = user ? "/app" : "/signup";

  const features: { icon: IconName; title: string; body: string }[] = [
    { icon: "sparkles", title: t("hero.f1t"), body: t("hero.f1d") },
    { icon: "edit", title: t("hero.f2t"), body: t("hero.f2d") },
    { icon: "check", title: t("hero.f3t"), body: t("hero.f3d") },
    { icon: "link", title: t("hero.f4t"), body: t("hero.f4d") },
    { icon: "stats", title: t("hero.f5t"), body: t("hero.f5d") },
    { icon: "user", title: t("hero.f6t"), body: t("hero.f6d") },
  ];

  return (
    <div className="min-h-screen bg-white">
      <header className="sticky top-0 z-40 border-b border-slate-100 bg-white/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5">
          <Logo href="/" />
          <nav className="hidden items-center gap-7 text-sm font-medium text-slate-600 md:flex">
            <a href="#features" className="hover:text-slate-900">
              Fonctionnalités
            </a>
            <a href="#how" className="hover:text-slate-900">
              Comment ça marche
            </a>
            <a href="#security" className="hover:text-slate-900">
              Sécurité
            </a>
          </nav>
          <div className="flex items-center gap-2">
            <Link href={user ? "/app" : "/login"} className="btn-ghost btn-sm sm:px-4 sm:py-2.5">
              {user ? "Mon espace" : t("hero.secondary")}
            </Link>
            <Link href={appHref} className="btn-primary btn-sm sm:px-4 sm:py-2.5">
              {user ? "Ouvrir l'agent" : t("hero.cta")}
            </Link>
          </div>
        </div>
      </header>

      <section className="relative overflow-hidden border-b border-slate-100">
        <div
          className="pointer-events-none absolute inset-0 -z-10"
          style={{
            background:
              "radial-gradient(700px 420px at 15% 0%, rgba(99,102,241,0.12), transparent 70%), radial-gradient(600px 420px at 90% 20%, rgba(6,182,212,0.10), transparent 65%)",
          }}
        />
        <div className="mx-auto grid max-w-6xl items-center gap-14 px-5 py-16 sm:py-24 lg:grid-cols-[1.05fr_0.95fr]">
          <div>
            <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-indigo-100 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
              </span>
              {t("hero.tagline")}
            </div>
            <h1 className="text-4xl font-extrabold leading-[1.08] tracking-tight text-slate-900 sm:text-5xl lg:text-6xl">
              {t("hero.title")}
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-600 sm:text-lg">
              {t("hero.subtitle")}
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Link href={appHref} className="btn-primary px-6 py-3 text-base">
                {t("hero.cta")}
                <Icon name="arrow" className="h-4 w-4" />
              </Link>
              <Link href={user ? "/app" : "/login"} className="btn-ghost px-6 py-3 text-base">
                {t("hero.secondary")}
              </Link>
            </div>
            <p className="mt-5 flex items-center gap-2 text-xs text-slate-500">
              <Icon name="check" className="h-4 w-4 text-emerald-500" />
              {t("hero.privacy")}
            </p>
          </div>

          <div className="relative">
            <div className="absolute -inset-6 -z-10 rounded-[36px] bg-gradient-to-br from-indigo-100 via-white to-cyan-50 blur-2xl" />
            <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-2xl shadow-slate-900/10">
              <div className="flex items-center justify-between rounded-2xl bg-[#0b1220] px-4 py-3 text-white">
                <div className="flex items-center gap-2 text-xs font-semibold">
                  <span className="dot bg-emerald-400" />
                  Agent actif
                </div>
                <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-slate-300">
                  Automatique
                </span>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2">
                {[
                  { label: "Aujourd'hui", value: "3" },
                  { label: "Réponses", value: "12" },
                  { label: "À valider", value: "1" },
                ].map((stat) => (
                  <div key={stat.label} className="rounded-xl bg-slate-50 px-3 py-2.5">
                    <p className="text-lg font-bold text-slate-900">{stat.value}</p>
                    <p className="text-[10px] font-medium text-slate-500">{stat.label}</p>
                  </div>
                ))}
              </div>
              <div className="mt-3 space-y-2">
                {[
                  { time: "09:00", text: "3 repères pour mieux choisir son matériel.", net: "Instagram · LinkedIn" },
                  { time: "12:30", text: "Coulisses : notre atelier ce matin.", net: "Facebook" },
                  { time: "18:00", text: "Une question ? Écrivez-nous en message.", net: "X · TikTok" },
                ].map((post) => (
                  <div key={post.time} className="flex gap-3 rounded-xl border border-slate-100 p-3">
                    <div className="w-10 shrink-0 text-[11px] font-bold text-indigo-600">{post.time}</div>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-slate-800">{post.text}</p>
                      <p className="mt-0.5 text-[10px] text-slate-400">{post.net}</p>
                    </div>
                    <span className="ml-auto self-start rounded-full bg-emerald-50 px-2 py-0.5 text-[9px] font-semibold text-emerald-700">
                      Prêt
                    </span>
                  </div>
                ))}
              </div>
              <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3">
                <Icon name="alert" className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <div>
                  <p className="text-[11px] font-semibold text-amber-800">Validation requise</p>
                  <p className="text-[10px] text-amber-700">Un client demande un remboursement. Aucune réponse publique envoyée.</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="features" className="mx-auto max-w-6xl px-5 py-16 sm:py-20">
        <div className="max-w-2xl">
          <p className="section-title">Tout-en-un</p>
          <h2 className="mt-2 text-3xl font-bold tracking-tight text-slate-900">
            Un agent qui connaît votre marque, pas un robot générique.
          </h2>
        </div>
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((feature) => (
            <div key={feature.title} className="card">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-indigo-50 text-indigo-600">
                <Icon name={feature.icon} />
              </span>
              <h3 className="mt-4 font-semibold text-slate-900">{feature.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{feature.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section id="how" className="border-y border-slate-100 bg-slate-50/70">
        <div className="mx-auto max-w-6xl px-5 py-16 sm:py-20">
          <div className="grid gap-10 lg:grid-cols-[0.8fr_1.2fr]">
            <div>
              <p className="section-title">Comment ça marche</p>
              <h2 className="mt-2 text-3xl font-bold tracking-tight text-slate-900">
                Opérationnel en moins de 10 minutes.
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-600">
                Pas d&apos;installation, pas de serveur à gérer. Votre agent tourne côté serveur, même quand
                l&apos;application est fermée.
              </p>
            </div>
            <div className="space-y-3">
              {[
                { n: "1", title: t("hero.step1t"), body: t("hero.step1d") },
                { n: "2", title: t("hero.step2t"), body: t("hero.step2d") },
                { n: "3", title: t("hero.step3t"), body: t("hero.step3d") },
              ].map((step) => (
                <div key={step.n} className="flex gap-4 rounded-2xl border border-slate-200 bg-white p-5">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-slate-900 text-sm font-bold text-white">
                    {step.n}
                  </span>
                  <div>
                    <h3 className="font-semibold text-slate-900">{step.title}</h3>
                    <p className="mt-1 text-sm text-slate-600">{step.body}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section id="security" className="mx-auto max-w-6xl px-5 py-16 sm:py-20">
        <div className="rounded-3xl bg-[#0b1220] p-8 text-white sm:p-12">
          <div className="grid gap-8 lg:grid-cols-[1.1fr_1fr]">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-indigo-300">Sécurité & contrôle</p>
              <h2 className="mt-3 text-2xl font-bold tracking-tight sm:text-3xl">
                L&apos;autonomie, avec des garde-fous.
              </h2>
              <p className="mt-3 max-w-lg text-sm leading-relaxed text-slate-300">
                L&apos;agent n&apos;invente jamais de prix, de date ni de fait. Les promotions, plaintes graves,
                sujets politiques, juridiques ou sensibles passent par vous.
              </p>
              <Link href={appHref} className="btn mt-6 bg-white px-5 py-3 text-slate-900 hover:bg-slate-100">
                {t("hero.cta")}
                <Icon name="arrow" className="h-4 w-4" />
              </Link>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {[
                "Isolation stricte par compte",
                "Jetons réseaux chiffrés côté serveur",
                "Quotas et anti-abus",
                "Journal de chaque action",
                "Pause générale ou par réseau",
                "HTTPS de bout en bout",
              ].map((item) => (
                <div key={item} className="flex items-start gap-2.5 rounded-xl border border-white/10 bg-white/5 p-3 text-xs text-slate-200">
                  <Icon name="check" className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                  {item}
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <footer className="border-t border-slate-100">
        <div className="mx-auto flex max-w-6xl flex-col gap-6 px-5 py-10 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <Logo />
            <p className="mt-3 max-w-xs text-xs leading-relaxed text-slate-500">
              Community manager IA pour les petites équipes qui veulent une présence régulière, sans y passer
              leurs journées.
            </p>
          </div>
          <div className="flex gap-10 text-xs">
            <div className="space-y-2">
              <p className="font-semibold text-slate-900">{t("footer.product")}</p>
              <Link href="/login" className="block text-slate-500 hover:text-slate-800">
                Connexion
              </Link>
              <Link href="/signup" className="block text-slate-500 hover:text-slate-800">
                Créer un compte
              </Link>
            </div>
            <div className="space-y-2">
              <p className="font-semibold text-slate-900">{t("footer.legal")}</p>
              <Link href="/legal/privacy" className="block text-slate-500 hover:text-slate-800">
                Confidentialité
              </Link>
              <Link href="/legal/terms" className="block text-slate-500 hover:text-slate-800">
                Conditions
              </Link>
            </div>
          </div>
        </div>
        <p className="border-t border-slate-100 px-5 py-4 text-center text-[11px] text-slate-400">
          © {new Date().getFullYear()} AutoCM. {t("footer.rights")}
        </p>
      </footer>
    </div>
  );
}
