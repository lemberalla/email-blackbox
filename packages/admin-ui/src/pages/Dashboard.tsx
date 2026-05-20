import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import type { ProviderHealth } from '../api/client';
import StatsCard from '../components/StatsCard';

function ProviderHealthPanel({ providers }: { providers: ProviderHealth[] }) {
  return (
    <section className="mb-8">
      <div className="mb-3 flex items-center justify-between">
        <p className="terminal-label">Provider Matrix</p>
        <span className="text-[11px] text-zinc-600">poll 5s</span>
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {providers.map((p) => {
          const isActive = p.healthy;
          const inCooldown = !!p.cooldownUntil;
          return (
            <div
              key={p.provider}
              className="terminal-panel p-5 transition-colors duration-200 hover:border-white/30"
            >
              <div className="mb-4 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className={`h-2 w-2 rounded-full shadow-[0_0_14px_currentColor] ${isActive ? 'bg-white text-white' : inCooldown ? 'bg-zinc-300 text-zinc-300' : 'bg-zinc-500 text-zinc-500'}`} />
                  <span className="text-sm font-semibold capitalize text-white">{p.provider}</span>
                </div>
                <span
                  className={`inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ring-1 ring-inset ${
                    isActive
                      ? 'bg-white/10 text-white ring-white/30'
                      : inCooldown
                      ? 'bg-white/[0.08] text-zinc-200 ring-white/25'
                      : 'bg-white/[0.06] text-zinc-400 ring-white/15'
                  }`}
                >
                  {isActive ? 'Healthy' : inCooldown ? 'Cooldown' : 'Degraded'}
                </span>
              </div>
              <dl className="space-y-2">
                <div className="flex justify-between items-center">
                  <dt className="text-xs text-zinc-500">Failures</dt>
                  <dd className={`text-xs font-medium tabular-nums ${p.consecutiveFailures > 0 ? 'text-zinc-200' : 'text-zinc-300'}`}>
                    {p.consecutiveFailures}
                  </dd>
                </div>
                {p.cooldownUntil && (
                  <div className="flex justify-between items-center">
                    <dt className="text-xs text-zinc-500">Cooldown until</dt>
                    <dd className="text-xs text-zinc-200">
                      {new Date(p.cooldownUntil).toLocaleTimeString()}
                    </dd>
                  </div>
                )}
                {p.lastSuccess && (
                  <div className="flex justify-between items-center">
                    <dt className="text-xs text-zinc-500">Last success</dt>
                    <dd className="text-xs text-zinc-300">{new Date(p.lastSuccess).toLocaleTimeString()}</dd>
                  </div>
                )}
                {p.lastFailure && (
                  <div className="flex justify-between items-center">
                    <dt className="text-xs text-zinc-500">Last failure</dt>
                    <dd className="text-xs text-zinc-300">{new Date(p.lastFailure).toLocaleTimeString()}</dd>
                  </div>
                )}
                {!p.cooldownUntil && !p.lastSuccess && !p.lastFailure && (
                  <div className="flex justify-between items-center">
                    <dt className="text-xs text-zinc-500">Status</dt>
                    <dd className="text-xs text-zinc-600">No activity yet</dd>
                  </div>
                )}
              </dl>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export default function Dashboard() {
  const { data: stats, isLoading, error } = useQuery({
    queryKey: ['stats'],
    queryFn: api.getStats,
    refetchInterval: 5000,
  });

  const { data: providerHealth } = useQuery({
    queryKey: ['providerHealth'],
    queryFn: api.getProviderHealth,
    refetchInterval: 5000,
  });

  if (isLoading) {
    return (
      <div className="flex items-center gap-2 text-sm text-zinc-500">
        <div className="h-4 w-4 animate-spin rounded-full border-2 border-white/20 border-t-white" />
        Loading...
      </div>
    );
  }
  if (error) return <p className="text-zinc-200 text-sm">Failed to load stats: {(error as Error).message}</p>;
  if (!stats) return null;

  return (
    <div>
      {providerHealth && <ProviderHealthPanel providers={providerHealth} />}

      <p className="terminal-label mb-3">All Time</p>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <StatsCard label="Total Sent" value={stats.totalSent} color="text-white" />
        <StatsCard label="Delivered" value={stats.totalDelivered} color="text-zinc-100" />
        <StatsCard label="Bounced" value={stats.totalBounced} color="text-zinc-300" />
        <StatsCard label="Failed" value={stats.totalFailed} color="text-zinc-300" />
        <StatsCard label="Dropped" value={stats.totalDropped} color="text-zinc-300" />
        <StatsCard label="Filtered" value={stats.totalFiltered} color="text-zinc-300" />
        <StatsCard label="Opened" value={stats.totalOpened} color="text-zinc-200" />
        <StatsCard label="Clicked" value={stats.totalClicked} color="text-zinc-200" />
        <StatsCard label="Dry Run" value={stats.totalDryRun} color="text-zinc-100" />
      </div>

      <p className="terminal-label mb-3">Last 24 Hours</p>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatsCard label="Sent" value={stats.last24h.sent} color="text-white" />
        <StatsCard label="Delivered" value={stats.last24h.delivered} color="text-zinc-100" />
        <StatsCard label="Bounced" value={stats.last24h.bounced} color="text-zinc-300" />
        <StatsCard label="Failed" value={stats.last24h.failed} color="text-zinc-300" />
      </div>
    </div>
  );
}
