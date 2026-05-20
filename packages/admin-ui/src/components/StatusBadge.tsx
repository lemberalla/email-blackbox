const statusStyles: Record<string, string> = {
  pending: 'bg-white/[0.06] text-zinc-300 ring-white/15 before:bg-zinc-400',
  forwarded: 'bg-white/10 text-white ring-white/30 before:bg-white',
  delivered: 'bg-white/10 text-white ring-white/30 before:bg-white',
  bounced: 'bg-white/[0.08] text-zinc-200 ring-white/25 before:bg-zinc-300',
  dropped: 'bg-zinc-300/10 text-zinc-300 ring-zinc-300/20 before:bg-zinc-400',
  filtered: 'bg-white/[0.06] text-zinc-300 ring-white/15 before:bg-zinc-400',
  dry_run: 'bg-white/[0.08] text-zinc-100 ring-white/25 before:bg-zinc-200',
  failed: 'bg-white/[0.08] text-zinc-200 ring-white/25 before:bg-zinc-300',
  processed: 'bg-white/10 text-white ring-white/30 before:bg-white',
  open: 'bg-white/[0.06] text-zinc-300 ring-white/15 before:bg-zinc-400',
  click: 'bg-white/[0.06] text-zinc-300 ring-white/15 before:bg-zinc-400',
  deferred: 'bg-white/[0.06] text-zinc-300 ring-white/15 before:bg-zinc-400',
  spamreport: 'bg-white/[0.06] text-zinc-300 ring-white/15 before:bg-zinc-400',
  unsubscribe: 'bg-zinc-300/10 text-zinc-300 ring-zinc-300/20 before:bg-zinc-400',
};

export default function StatusBadge({ status }: { status: string }) {
  const style = statusStyles[status] || 'bg-zinc-300/10 text-zinc-300 ring-zinc-300/20 before:bg-zinc-400';
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ring-1 ring-inset before:h-1.5 before:w-1.5 before:rounded-full ${style}`}>
      {status.replace('_', ' ')}
    </span>
  );
}
