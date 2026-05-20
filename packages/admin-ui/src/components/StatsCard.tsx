interface StatsCardProps {
  label: string;
  value: number;
  sub?: string;
  color?: string;
}

export default function StatsCard({ label, value, sub, color = 'text-white' }: StatsCardProps) {
  return (
    <div className="terminal-panel p-4 transition-colors duration-200 hover:border-white/30">
      <div className="flex items-center justify-between gap-3">
        <p className="terminal-label truncate">{label}</p>
        <span className="text-[10px] text-zinc-600">live</span>
      </div>
      <p className={`mt-3 text-2xl font-bold tabular-nums tracking-tight ${color}`}>{value.toLocaleString()}</p>
      {sub && <p className="mt-1.5 text-xs text-zinc-500">{sub}</p>}
    </div>
  );
}
