import type { Platform } from "@/lib/types";

/** Logos officiels simplifiés des réseaux (SVG local, sans dépendance externe). */
export function PlatformLogo({
  platform,
  className = "h-5 w-5",
  muted = false,
}: {
  platform: Platform;
  className?: string;
  muted?: boolean;
}) {
  if (platform === "facebook") {
    return (
      <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
        <circle cx="12" cy="12" r="11" fill={muted ? "#94a3b8" : "#1877F2"} />
        <path
          fill="#fff"
          d="M13.4 21v-7.1h2.4l.4-2.8h-2.8V9.3c0-.8.2-1.4 1.4-1.4h1.5V5.4c-.3 0-1.2-.1-2.2-.1-2.2 0-3.7 1.3-3.7 3.8v2h-2.4v2.8h2.4V21h3Z"
        />
      </svg>
    );
  }
  if (platform === "instagram") {
    return (
      <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
        <defs>
          <linearGradient id="ig-logo" x1="0" y1="1" x2="1" y2="0">
            <stop offset="0%" stopColor={muted ? "#94a3b8" : "#FEDA75"} />
            <stop offset="35%" stopColor={muted ? "#94a3b8" : "#D62976"} />
            <stop offset="70%" stopColor={muted ? "#94a3b8" : "#962FBF"} />
            <stop offset="100%" stopColor={muted ? "#94a3b8" : "#4F5BD5"} />
          </linearGradient>
        </defs>
        <rect x="2" y="2" width="20" height="20" rx="6" fill="url(#ig-logo)" />
        <rect x="6.2" y="6.2" width="11.6" height="11.6" rx="3.4" fill="none" stroke="#fff" strokeWidth="1.7" />
        <circle cx="12" cy="12" r="2.9" fill="none" stroke="#fff" strokeWidth="1.7" />
        <circle cx="16.4" cy="7.6" r="0.95" fill="#fff" />
      </svg>
    );
  }
  if (platform === "linkedin") {
    return (
      <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
        <rect x="2" y="2" width="20" height="20" rx="4" fill={muted ? "#94a3b8" : "#0A66C2"} />
        <path
          fill="#fff"
          d="M7.1 9.5H4.7V19h2.4V9.5ZM5.9 8.3a1.4 1.4 0 1 0 0-2.8 1.4 1.4 0 0 0 0 2.8ZM19.3 13.6c0-2.6-1.4-3.9-3.3-3.9-1.5 0-2.2.8-2.6 1.4V9.5h-2.4V19h2.4v-5.1c0-1.3.3-2.6 1.9-2.6s1.6 1.5 1.6 2.7v5h2.4v-5.4Z"
        />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <rect x="1.5" y="5" width="21" height="14" rx="4" fill={muted ? "#94a3b8" : "#FF0000"} />
      <path fill="#fff" d="M10 8.8v6.4L15.4 12 10 8.8Z" />
    </svg>
  );
}
