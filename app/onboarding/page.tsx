import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { Logo } from "@/components/logo";
import { requireUser } from "@/lib/auth";
import { getSettings } from "@/lib/data";
import { getDict } from "@/lib/i18n";
import { DEFAULT_SETTINGS } from "@/lib/defaults";
import { OnboardingWizard } from "./wizard";

export const metadata: Metadata = { title: "Configurer mon agent" };

export default async function OnboardingPage() {
  const user = await requireUser();
  const existing = await getSettings(user.id);
  if (existing) redirect("/app");
  const { locale, t } = await getDict();

  return (
    <div className="min-h-screen bg-[#f4f5f8]">
      <header className="border-b border-slate-200 bg-white/80 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between px-5">
          <Logo href="/" />
          <span className="text-xs font-medium text-slate-400">{t("onb.title")}</span>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-8 sm:px-5 sm:py-12">
        <div className="mb-7">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">{t("onb.title")}</h1>
          <p className="mt-2 text-sm text-slate-500">{t("onb.sub")}</p>
        </div>
        <OnboardingWizard locale={locale} defaults={DEFAULT_SETTINGS} />
      </main>
    </div>
  );
}
