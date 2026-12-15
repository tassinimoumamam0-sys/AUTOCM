"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Logo } from "./logo";
import { Icon, type IconName } from "./icons";
import { logoutAction } from "@/app/(auth)/actions";
import { setLocaleAction } from "@/app/actions";

export type NavItem = { href: string; label: string; icon: IconName };

function isActive(pathname: string, href: string): boolean {
  if (href === "/app") return pathname === "/app";
  return pathname === href || pathname.startsWith(`${href}/`);
}

function NavList({ items, onNavigate }: { items: NavItem[]; onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav className="space-y-1">
      {items.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          onClick={onNavigate}
          data-active={isActive(pathname, item.href)}
          className="sidebar-link"
        >
          <Icon name={item.icon} className="h-4.5 w-4.5" />
          <span className="flex-1">{item.label}</span>
        </Link>
      ))}
    </nav>
  );
}

function LocaleSwitch({ locale, next }: { locale: string; next: string }) {
  return (
    <form action={setLocaleAction}>
      <input type="hidden" name="next" value={next} />
      <input type="hidden" name="locale" value={locale === "fr" ? "en" : "fr"} />
      <button
        type="submit"
        className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400 hover:bg-white/10 hover:text-white"
      >
        <Icon name="globe" className="h-3.5 w-3.5" />
        {locale === "fr" ? "EN" : "FR"}
      </button>
    </form>
  );
}

export function SideNav({
  items,
  userName,
  email,
  locale,
  paused,
  statusLabel,
  inboxCount,
  settingsLabel,
  logoutLabel,
  workspaceLabel,
  manageLabel,
  profileLabel,
  openInboxLabel,
}: {
  items: NavItem[];
  userName: string;
  email: string;
  locale: string;
  paused: boolean;
  statusLabel: string;
  inboxCount: number;
  settingsLabel: string;
  logoutLabel: string;
  workspaceLabel: string;
  manageLabel: string;
  profileLabel: string;
  openInboxLabel: string;
}) {
  const pathname = usePathname();
  const initials = (userName || email).slice(0, 2).toUpperCase();

  return (
    <aside className="flex h-full w-64 flex-col bg-[#0b1220] px-4 py-6">
      <div className="px-2">
        <Logo href="/app" dark />
      </div>

      <div className="mt-8 flex-1 overflow-y-auto">
        <p className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">{workspaceLabel}</p>
        <NavList items={items} />
        <div className="mt-6 border-t border-white/10 pt-4">
          <Link
            href="/app/settings"
            data-active={pathname === "/app/settings"}
            className="sidebar-link"
          >
            <Icon name="settings" className="h-4.5 w-4.5" />
            <span className="flex-1">{settingsLabel}</span>
          </Link>
          {inboxCount > 0 && (
            <Link href="/app/inbox" className="mt-3 block rounded-xl border border-amber-400/20 bg-amber-400/10 p-3">
              <p className="text-[11px] font-semibold text-amber-200">{inboxCount} à valider</p>
              <p className="mt-0.5 text-[10px] text-amber-200/70">{openInboxLabel}</p>
            </Link>
          )}
        </div>
      </div>

      <div className="mt-4 rounded-xl border border-white/10 bg-white/5 p-3">
        <div className="flex items-center gap-2">
          <span className={`dot ${paused ? "bg-amber-400" : "bg-emerald-400"}`} />
          <span className="text-xs font-semibold text-white">{statusLabel}</span>
        </div>
        <Link href="/app/settings" className="mt-2 block text-[11px] text-slate-400 hover:text-slate-200">
          {manageLabel} →
        </Link>
      </div>

      <div className="mt-4 flex items-center gap-2.5 border-t border-white/10 pt-4">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-indigo-500/20 text-xs font-bold text-indigo-200">
          {initials}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-semibold text-white">{userName || "Mon compte"}</p>
          <p className="truncate text-[10px] text-slate-400">{email}</p>
        </div>
        <LocaleSwitch locale={locale} next="/app" />
      </div>
      <div className="mt-2 flex items-center justify-between">
        <Link href="/app/profile" className="text-[11px] font-medium text-slate-400 hover:text-white">
          {profileLabel}
        </Link>
        <form action={logoutAction}>
          <button type="submit" className="text-[11px] font-medium text-slate-400 hover:text-white">
            {logoutLabel}
          </button>
        </form>
      </div>
    </aside>
  );
}

export function MobileChrome({
  items,
  userName,
  locale,
  paused,
  statusLabel,
  inboxCount,
  logoutLabel,
}: {
  items: NavItem[];
  userName: string;
  locale: string;
  paused: boolean;
  statusLabel: string;
  inboxCount: number;
  logoutLabel: string;
}) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const primary = items.slice(0, 4);

  return (
    <>
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-slate-200 bg-white/90 px-4 backdrop-blur md:hidden">
        <Logo href="/app" compact />
        <div className="flex items-center gap-2">
          <span className="flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-semibold text-slate-600">
            <span className={`dot ${paused ? "bg-amber-500" : "bg-emerald-500"}`} />
            {statusLabel}
          </span>
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="grid h-9 w-9 place-items-center rounded-xl text-slate-600 hover:bg-slate-100"
            aria-label="Menu"
          >
            <Icon name="menu" />
          </button>
        </div>
      </header>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        <div className="grid grid-cols-5">
          {primary.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`flex flex-col items-center gap-1 py-2.5 text-[10px] font-medium ${
                isActive(pathname, item.href) ? "text-indigo-600" : "text-slate-500"
              }`}
            >
              <Icon name={item.icon} className="h-5 w-5" />
              <span className="max-w-full truncate px-1">{item.label.split(" ")[0]}</span>
            </Link>
          ))}
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="relative flex flex-col items-center gap-1 py-2.5 text-[10px] font-medium text-slate-500"
          >
            <Icon name="menu" className="h-5 w-5" />
            Menu
            {inboxCount > 0 && (
              <span className="absolute right-4 top-1.5 grid h-4 min-w-4 place-items-center rounded-full bg-rose-500 px-1 text-[9px] font-bold text-white">
                {inboxCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {open && (
        <div className="fixed inset-0 z-50 md:hidden">
          <button
            type="button"
            aria-label="Fermer"
            className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm"
            onClick={() => setOpen(false)}
          />
          <div className="absolute inset-y-0 right-0 flex w-[86%] max-w-xs flex-col bg-[#0b1220] px-4 py-5 shadow-2xl">
            <div className="flex items-center justify-between px-1">
              <Logo href="/app" dark />
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="grid h-9 w-9 place-items-center rounded-xl text-slate-300 hover:bg-white/10"
                aria-label="Fermer"
              >
                <Icon name="close" />
              </button>
            </div>
            <p className="mt-5 px-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              {userName || "Espace"}
            </p>
            <div className="mt-2 flex-1 overflow-y-auto">
              <NavList items={items} onNavigate={() => setOpen(false)} />
              <Link
                href="/app/profile"
                onClick={() => setOpen(false)}
                className="sidebar-link mt-1"
                data-active={pathname === "/app/profile"}
              >
                <Icon name="user" className="h-4.5 w-4.5" />
                Mon compte
              </Link>
            </div>
            <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-4">
              <LocaleSwitch locale={locale} next={pathname} />
              <form action={logoutAction}>
                <button type="submit" className="flex items-center gap-1.5 text-xs font-medium text-slate-300 hover:text-white">
                  <Icon name="logout" className="h-4 w-4" />
                  {logoutLabel}
                </button>
              </form>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
