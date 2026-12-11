import { logStatusLabel, logStatusTone, type LogKind, type Tone } from "@/lib/admin/buyer-logs";

// A status chip for the email, call and campaign logs. The words carry the meaning; colour only helps.

export const TONE_CLASSES: Record<Tone, string> = {
  slate: "bg-slate-200 text-slate-800",
  sky: "bg-sky-100 text-sky-900",
  amber: "bg-amber-100 text-amber-900",
  green: "bg-green-100 text-green-900",
  red: "bg-red-100 text-red-900",
  violet: "bg-violet-100 text-violet-900",
};

const badge = "inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold";

export function LogStatusBadge({ kind, status, prefix }: { kind: LogKind | "campaign"; status: string | null | undefined; prefix?: string }) {
  const label = logStatusLabel(kind, status);
  if (!label) return null;
  return (
    <span className={`${badge} ${TONE_CLASSES[logStatusTone(kind, status)]}`}>
      {prefix ? <span className="font-medium opacity-80">{prefix} </span> : null}
      {label}
    </span>
  );
}
