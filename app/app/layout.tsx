import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { countInboxNeedingApproval, getSettings } from "@/lib/data";
import { getDict } from "@/lib/i18n";
import { MobileChrome, SideNav, type NavItem } from "@/components/app-nav";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const settings = await getSettings(user.id);
  if (!settings) redirect("/onboarding");
  const { locale, t } = await getDict();
  const inboxCount = await countInboxNeedingApproval(user.id);
  const paused = settings.agent_paused === 1;

  const items: NavItem[] = [
    { href: "/app", label: t("nav.dashboard"), icon: "dashboard" },
    { href: "/app/calendar", label: t("nav.calendar"), icon: "calendar" },
    { href: "/app/inbox", label: t("nav.inbox"), icon: "inbox" },
    { href: "/app/stats", label: t("nav.stats"), icon: "stats" },
    { href: "/app/library", label: t("nav.library"), icon: "library" },
    { href: "/app/activity", label: t("nav.activity"), icon: "activity" },
    { href: "/app/accounts", label: t("nav.accounts"), icon: "accounts" },
  ];

  const mobileItems: NavItem[] = [
    ...items,
    { href: "/app/settings", label: t("nav.settings"), icon: "settings" },
  ];

  return (
    <div className="min-h-screen bg-[#f4f5f8]">
      <div className="fixed inset-y-0 left-0 z-40 hidden md:block">
        <SideNav
          items={items}
          userName={user.name || ""}
          email={user.email}
          locale={locale}
          paused={paused}
          statusLabel={paused ? t("common.paused") : t("common.active")}
          inboxCount={inboxCount}
          settingsLabel={t("nav.settings")}
          logoutLabel={t("nav.logout")}
          workspaceLabel={t("nav.workspace")}
          manageLabel={t("nav.manage")}
          profileLabel={t("nav.profile")}
          openInboxLabel={t("nav.inbox")}
        />
      </div>
      <div className="md:pl-64">
        <MobileChrome
          items={mobileItems}
          userName={user.name || user.email}
          locale={locale}
          paused={paused}
          statusLabel={paused ? t("common.paused") : t("common.active")}
          inboxCount={inboxCount}
          logoutLabel={t("nav.logout")}
        />
        <main className="mx-auto w-full max-w-6xl px-4 pb-28 pt-5 sm:px-6 md:pb-14 md:pt-8">{children}</main>
      </div>
    </div>
  );
}
