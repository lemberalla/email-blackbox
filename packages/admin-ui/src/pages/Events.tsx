import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import { api } from '../api/client';
import StatusBadge from '../components/StatusBadge';
import Pagination from '../components/Pagination';
import { Link } from 'react-router-dom';

export default function Events() {
  const [page, setPage] = useState(1);

  const { data, isLoading, error } = useQuery({
    queryKey: ['events', page],
    queryFn: () => api.getEvents(page),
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
  if (error) return <p className="text-sm text-zinc-200">Failed to load events: {(error as Error).message}</p>;
  if (!data) return null;

  return (
    <div>
      <div className="mb-5 flex items-center justify-between">
        <div />
        <span className="text-xs font-medium text-zinc-500">{data.total.toLocaleString()} total events</span>
      </div>

      {data.data.length === 0 ? (
        <div className="terminal-panel p-12 text-center">
          <p className="text-sm text-zinc-500">No webhook events received yet</p>
        </div>
      ) : (
        <div className="terminal-panel p-5">
          <div className="overflow-x-auto">
            <table className="terminal-table w-full">
              <thead>
                <tr className="text-left">
                  <th>Time</th>
                  <th>Event</th>
                  <th>Email</th>
                  <th>Trace ID</th>
                  <th>Details</th>
                </tr>
              </thead>
              <tbody>
                {data.data.map((evt) => (
                  <tr key={evt.id} className="terminal-row">
                    <td className="whitespace-nowrap text-zinc-500">
                      {format(new Date(evt.receivedAt), 'MMM d, HH:mm:ss')}
                    </td>
                    <td>
                      <StatusBadge status={evt.event.event} />
                    </td>
                    <td className="text-zinc-100">{evt.event.email}</td>
                    <td>
                      {evt.sendId ? (
                        <Link
                          to={`/traces/${evt.sendId}`}
                          className="rounded-md border border-white/15 bg-white/[0.06] px-2 py-1 text-xs text-white transition-colors hover:border-white/40 hover:bg-white/15"
                        >
                          {evt.sendId.slice(0, 12)}
                        </Link>
                      ) : (
                        <span className="text-zinc-700">null</span>
                      )}
                    </td>
                    <td className="text-xs text-zinc-500">
                      {(evt.event.reason as string) || (evt.event.url as string) || 'empty'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={page} totalPages={data.totalPages} onPageChange={setPage} />
        </div>
      )}
    </div>
  );
}
