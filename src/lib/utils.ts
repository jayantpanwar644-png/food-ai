import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatTimeRemaining(iso: string): string {
  const diffMs = new Date(iso).getTime() - Date.now();
  if (diffMs <= 0) return "Expired";
  const hours = Math.floor(diffMs / 3600000);
  const mins = Math.floor((diffMs % 3600000) / 60000);
  if (hours >= 24) {
    const days = Math.floor(hours / 24);
    return `${days}d ${hours % 24}h left`;
  }
  return `${hours}h ${mins}m left`;
}

export function getMatchBadgeStyle(score: number): {
  label: string;
  bg: string;
  text: string;
  border: string;
} {
  if (score >= 90) {
    return {
      label: "Excellent Match",
      bg: "bg-emerald-950/70",
      text: "text-emerald-300",
      border: "border-emerald-500/40",
    };
  }
  if (score >= 75) {
    return {
      label: "Good Match",
      bg: "bg-emerald-950/50",
      text: "text-emerald-400",
      border: "border-emerald-500/30",
    };
  }
  if (score >= 50) {
    return {
      label: "Moderate Match",
      bg: "bg-[#F26B27]/15",
      text: "text-[#ff8b4d]",
      border: "border-[#F26B27]/40",
    };
  }
  return {
    label: "Low Match",
    bg: "bg-white/[0.05]",
    text: "text-stone-400",
    border: "border-white/15",
  };
}

export function resolveMediaUrl(url: string | undefined | null): string {
  if (!url) return "";
  if (url.startsWith("http://") || url.startsWith("https://")) return url;
  return url;
}

export function extractErrorMessage(err: unknown, fallback = "Something went wrong."): string {
  const e = err as { response?: { data?: { detail?: unknown } }; message?: string };
  const detail = e?.response?.data?.detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail) && detail.length > 0) {
    return detail.map((d: { msg?: string }) => d?.msg || JSON.stringify(d)).join("; ");
  }
  return e?.message || fallback;
}
