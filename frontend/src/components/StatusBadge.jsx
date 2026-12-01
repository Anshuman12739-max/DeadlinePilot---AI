import { CheckCircle2, Clock, Loader2, XCircle, AlertTriangle, PauseCircle, RotateCw, ShieldAlert } from "lucide-react";

const STATUS_STYLES = {
  PENDING: {
    cls: "bg-amber-500/15 text-amber-300 border-amber-500/30",
    icon: Clock,
  },
  RUNNING: {
    cls: "bg-blue-500/20 text-blue-300 border-blue-500/40",
    icon: Loader2,
    spin: true,
  },
  DONE: {
    cls: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
    icon: CheckCircle2,
  },
  COMPLETED: {
    cls: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
    icon: CheckCircle2,
  },
  SUCCESS: {
    cls: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
    icon: CheckCircle2,
  },
  FAILED: {
    cls: "bg-rose-500/15 text-rose-300 border-rose-500/35",
    icon: XCircle,
  },
  APPROVED: {
    cls: "bg-violet-500/15 text-violet-300 border-violet-500/35",
    icon: CheckCircle2,
  },
  IN_PROGRESS: {
    cls: "bg-blue-500/20 text-blue-300 border-blue-500/40",
    icon: Loader2,
    spin: true,
  },
  STOPPED: {
    cls: "bg-slate-600/25 text-slate-300 border-slate-500/40",
    icon: PauseCircle,
  },
  INFO: {
    cls: "bg-cyan-500/15 text-cyan-300 border-cyan-500/30",
    icon: AlertTriangle,
  },
  RETRYING: {
    cls: "bg-amber-500/15 text-amber-300 border-amber-500/35",
    icon: RotateCw,
    spin: true,
  },
  FALLBACK: {
    cls: "bg-violet-500/15 text-violet-300 border-violet-500/35",
    icon: ShieldAlert,
  },
};

export default function StatusBadge({ status }) {
  const key = (status || "PENDING").toUpperCase();
  const cfg = STATUS_STYLES[key] || STATUS_STYLES.PENDING;
  const Icon = cfg.icon;

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${cfg.cls}`}
    >
      <Icon className={`w-3.5 h-3.5 ${cfg.spin ? "animate-spin" : ""}`} />
      {key}
    </span>
  );
}

