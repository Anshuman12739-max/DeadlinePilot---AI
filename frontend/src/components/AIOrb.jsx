import { BrainCircuit } from "lucide-react";

export default function AIOrb({ active = false, model = "gemini-3.6-flash", runningCount = 0 }) {
  return (
    <div className="relative flex flex-col items-center justify-center py-4 select-none">
      {/* Outer Ambient Halo */}
      <div
        className={`absolute w-44 h-44 rounded-full blur-2xl transition-opacity duration-500 ${
          active
            ? "bg-gradient-to-tr from-violet-500/35 via-blue-500/30 to-cyan-400/25 opacity-100"
            : "bg-gradient-to-tr from-violet-600/20 to-blue-600/20 opacity-75"
        }`}
      />

      {/* Rotating Ring */}
      <div className="relative w-32 h-32 flex items-center justify-center">
        <div
          className={`absolute inset-0 rounded-full border border-dashed ${
            active ? "border-cyan-400/50" : "border-violet-400/30"
          } animate-orb-spin`}
        />
        <div
          className="absolute inset-2 rounded-full border border-blue-400/25 animate-orb-spin"
          style={{ animationDirection: "reverse", animationDuration: "20s" }}
        />

        {/* Core Glass Orb */}
        <div className="relative w-20 h-20 rounded-full bg-gradient-to-br from-violet-600/40 via-indigo-600/35 to-blue-500/40 border border-white/20 backdrop-blur-xl flex items-center justify-center shadow-glow animate-orb-breathe">
          <BrainCircuit className={`w-8 h-8 ${active ? "text-cyan-200" : "text-violet-200"}`} />
        </div>
      </div>

      <div className="mt-3 text-center space-y-1">
        <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-white/[0.05] border border-white/[0.09] text-slate-200">
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              active ? "bg-cyan-400 animate-ping" : "bg-emerald-400"
            }`}
          />
          {active ? `Executing (${runningCount} active)` : "Agent Ready"}
        </div>
        <div className="text-[11px] font-mono text-slate-400">{model}</div>
      </div>
    </div>
  );
}

