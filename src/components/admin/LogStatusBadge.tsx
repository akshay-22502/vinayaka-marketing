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

const DOT_CLASSES: Record<Tone, string> = {
  slate: "bg-slate-400",
  sky: "bg-sky-600",
  amber: "bg-amber-500",
  green: "bg-green-600",
  red: "bg-red-600",
  violet: "bg-violet-600",
};

const badge = "badge";

export function LogStatusBadge({ kind, status, prefix, plain = false }: { kind: LogKind | "campaign"; status: string | null | undefined; prefix?: string; /** A dot and words instead of a filled chip, for a list where several sit together. */ plain?: boolean }) {
  const label = logStatusLabel(kind, status);
  if (!label) return null;
  if (plain) {
    return (
      <span className="inline-flex items-baseline gap-1.5 text-[13px] text-ink">
        <span aria-hidden="true" className={`size-1.5 shrink-0 -translate-y-px rounded-full ${DOT_CLASSES[logStatusTone(kind, status)]}`} />
        <span>
          {prefix ? <span className="text-mute">{prefix} </span> : null}
          {label}
        </span>
      </span>
    );
  }
  return (
    <span className={`${badge} ${TONE_CLASSES[logStatusTone(kind, status)]}`}>
      {prefix ? <span className="font-medium opacity-80">{prefix} </span> : null}
      {label}
    </span>
  );
}
