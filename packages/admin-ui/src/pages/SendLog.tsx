import { useState } from 'react';
import type { FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import type { TraceSearchFilters } from '../api/client';
import LogTable from '../components/LogTable';
import Pagination from '../components/Pagination';

const statusOptions = ['pending', 'forwarded', 'delivered', 'bounced', 'dropped', 'filtered', 'dry_run', 'failed'];
const providerOptions = ['sendgrid', 'ses', 'postmark'];

function cleanFilters(filters: TraceSearchFilters): TraceSearchFilters {
  return Object.fromEntries(
    Object.entries(filters).map(([key, value]) => [key, value?.trim()]).filter(([, value]) => Boolean(value)),
  );
}

export default function SendLog() {
  const [page, setPage] = useState(1);
  const [draftFilters, setDraftFilters] = useState<TraceSearchFilters>({});
  const [filters, setFilters] = useState<TraceSearchFilters>({});
  const hasFilters = Object.values(filters).some(Boolean);

  const { data, isLoading, error } = useQuery({
    queryKey: ['traces', page, filters],
    queryFn: () => api.getTraces(page, 20, filters),
    refetchInterval: 5000,
  });

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setPage(1);
    setFilters(cleanFilters(draftFilters));
  };

  const clearFilters = () => {
    setDraftFilters({});
    setFilters({});
    setPage(1);
  };

  if (isLoading) {
    return (
      <div className="flex items-center gap-2 text-sm text-zinc-500">
        <div className="h-4 w-4 animate-spin rounded-full border-2 border-white/20 border-t-white" />
        Loading...
      </div>
    );
  }
  if (error) return <p className="text-sm text-zinc-200">Failed to load traces: {(error as Error).message}</p>;
  if (!data) return null;

  return (
    <div>
      <form onSubmit={handleSubmit} className="terminal-panel mb-5 p-4">
        <div className="mb-3 flex items-center justify-between">
          <p className="terminal-label">Trace Query</p>
          <span className="text-[11px] text-zinc-600">GET /api/traces</span>
        </div>
        <div className="grid gap-3 md:grid-cols-[minmax(0,2fr)_minmax(180px,1fr)_140px_140px_auto]">
          <input
            className="terminal-input"
            placeholder="Search traces"
            value={draftFilters.q || ''}
            onChange={(event) => setDraftFilters({ ...draftFilters, q: event.target.value })}
          />
          <input
            className="terminal-input"
            placeholder="Recipient email"
            value={draftFilters.email || ''}
            onChange={(event) => setDraftFilters({ ...draftFilters, email: event.target.value })}
          />
          <select
            className="terminal-input capitalize"
            value={draftFilters.status || ''}
            onChange={(event) => setDraftFilters({ ...draftFilters, status: event.target.value })}
          >
            <option value="">Any status</option>
            {statusOptions.map(status => (
              <option key={status} value={status}>{status.replace('_', ' ')}</option>
            ))}
          </select>
          <select
            className="terminal-input capitalize"
            value={draftFilters.provider || ''}
            onChange={(event) => setDraftFilters({ ...draftFilters, provider: event.target.value })}
          >
            <option value="">Any provider</option>
            {providerOptions.map(provider => (
              <option key={provider} value={provider}>{provider}</option>
            ))}
          </select>
          <div className="flex gap-2">
            <button
              type="submit"
              className="terminal-button"
            >
              Search
            </button>
            {hasFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="terminal-button-muted"
              >
                Clear
              </button>
            )}
          </div>
        </div>
      </form>

      <div className="mb-5 flex items-center justify-between">
        <span className="text-xs font-medium text-zinc-500">{data.total.toLocaleString()} total traces</span>
      </div>

      {data.data.length === 0 ? (
        <div className="terminal-panel p-12 text-center">
          <p className="text-sm text-zinc-500">{hasFilters ? 'No traces match these filters' : 'No traces recorded yet'}</p>
        </div>
      ) : (
        <div className="terminal-panel p-5">
          <LogTable logs={data.data} />
          <Pagination page={page} totalPages={data.totalPages} onPageChange={setPage} />
        </div>
      )}
    </div>
  );
}
