import { Icon, type IconName } from "./icons";
import { PLATFORM_LABELS, parsePlatforms } from "@/lib/types";

export function StatusBadge({ status, label }: { status: string; label: string }) {
  const styles: Record<string, string> = {
    published: "badge-green",
    scheduled: "badge-indigo",
    pending: "badge-amber",
    failed: "badge-red",
    rejected: "badge-slate",
    ready: "badge-indigo",
    draft: "badge-amber",
  };
  return (
    <span className={styles[status] ?? "badge-slate"}>
      <span
        className={`dot ${
          status === "published"
            ? "bg-emerald-500"
            : status === "pending"
              ? "bg-amber-500"
              : status === "failed"
                ? "bg-rose-500"
                : status === "draft"
                  ? "bg-amber-500"
                  : status === "scheduled" || status === "ready"
                    ? "bg-indigo-500"
                    : "bg-slate-400"
        }`}
      />
      {label}
    </span>
  );
}

export function PlatformChips({ platforms }: { platforms: string }) {
  const list = parsePlatforms(platforms);
  if (list.length === 0) return <span className="text-xs text-slate-400">—</span>;
  return (
    <span className="flex flex-wrap gap-1">
      {list.map((platform) => (
        <span key={platform} className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
          {PLATFORM_LABELS[platform]}
        </span>
      ))}
    </span>
  );
}

export function Empty({
  icon = "sparkles",
  title,
  body,
  action,
}: {
  icon?: IconName;
  title: string;
  body?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 px-6 py-10 text-center">
      <span className="grid h-11 w-11 place-items-center rounded-xl bg-white text-slate-400 shadow-sm">
        <Icon name={icon} />
      </span>
      <p className="mt-3 text-sm font-semibold text-slate-800">{title}</p>
      {body && <p className="mt-1 max-w-sm text-xs leading-relaxed text-slate-500">{body}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div>
        <h1 className="page-title">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Banner({
  tone = "info",
  children,
}: {
  tone?: "info" | "success" | "warning" | "error";
  children: React.ReactNode;
}) {
  const styles = {
    info: "border-indigo-200 bg-indigo-50 text-indigo-800",
    success: "border-emerald-200 bg-emerald-50 text-emerald-800",
    warning: "border-amber-200 bg-amber-50 text-amber-800",
    error: "border-rose-200 bg-rose-50 text-rose-800",
  };
  const icons: Record<string, IconName> = {
    info: "sparkles",
    success: "check",
    warning: "alert",
    error: "alert",
  };
  return (
    <div className={`flex items-start gap-3 rounded-xl border px-4 py-3 text-sm ${styles[tone]}`}>
      <Icon name={icons[tone]} className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="leading-relaxed">{children}</div>
    </div>
  );
}
