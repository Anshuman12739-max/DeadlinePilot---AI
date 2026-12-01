export default function MetricCard({ label, value, hint, icon: Icon, iconBg, iconColor }) {
  return (
    <div className="glass-card-hover p-4 flex flex-col justify-between gap-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-slate-400">{label}</span>
        <div className={`w-8 h-8 rounded-xl flex items-center justify-center border border-white/[0.06] ${iconBg}`}>
          <Icon className={`w-4 h-4 ${iconColor}`} />
        </div>
      </div>
      <div>
        <div className="text-2xl font-bold tracking-tight text-white">{value}</div>
        {hint && <div className="text-[11px] text-slate-500 mt-0.5 truncate">{hint}</div>}
      </div>
    </div>
  );
}

