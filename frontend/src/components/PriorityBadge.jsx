const PRIORITY_STYLES = {
  HIGH: "bg-rose-500/15 text-rose-300 border-rose-500/30",
  MEDIUM: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  LOW: "bg-sky-500/15 text-sky-300 border-sky-500/30",
};

export default function PriorityBadge({ priority }) {
  const key = (priority || "MEDIUM").toUpperCase();
  const cls = PRIORITY_STYLES[key] || PRIORITY_STYLES.MEDIUM;
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold tracking-wide border ${cls}`}
    >
      {key}
    </span>
  );
}

