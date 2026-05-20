import { useParams, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import { api } from '../api/client';
import StatusBadge from '../components/StatusBadge';
import JsonViewer from '../components/JsonViewer';

function DetailRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-white/10 py-2.5 last:border-0">
      <dt className="text-xs font-medium text-zinc-500">{label}</dt>
      <dd className="max-w-[62%] text-right text-sm text-zinc-100">{children}</dd>
    </div>
  );
}

export default function SendDetail() {
  const { id } = useParams<{ id: string }>();

  const { data, isLoading, error } = useQuery({
    queryKey: ['trace', id],
    queryFn: () => api.getTrace(id!),
    enabled: !!id,
  });

  if (isLoading) {
    return (
      <div className="flex items-center gap-2 text-sm text-zinc-500">
        <div className="h-4 w-4 animate-spin rounded-full border-2 border-white/20 border-t-white" />
        Loading...
      </div>
    );
  }
  if (error) return <p className="text-sm text-zinc-200">Failed to load: {(error as Error).message}</p>;
  if (!data) return null;

  const messageId = data.providerMessageId || data.sendgridMessageId;

  return (
    <div>
      <Link
        to="/traces"
        className="mb-5 inline-flex items-center gap-1.5 text-xs text-zinc-500 transition-colors hover:text-white"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="15 18 9 12 15 6" />
        </svg>
        Back to traces
      </Link>

      <div className="mb-6 flex items-center gap-3">
        <StatusBadge status={data.status} />
        {data.provider && (
          <span className="text-xs font-medium capitalize text-zinc-500">via {data.provider}</span>
        )}
      </div>

      <div className="mb-5 grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Details */}
        <div className="terminal-panel p-5">
          <h2 className="terminal-label mb-3">Details</h2>
          <dl>
            <DetailRow label="ID">
              <span className="font-mono text-xs">{data.id}</span>
            </DetailRow>
            <DetailRow label="From">{data.from}</DetailRow>
            <DetailRow label="To">{data.recipients.join(', ')}</DetailRow>
            {data.filteredRecipients && data.filteredRecipients.length > 0 && (
              <DetailRow label="Filtered">
                <span className="text-zinc-300">{data.filteredRecipients.join(', ')}</span>
              </DetailRow>
            )}
            <DetailRow label="Subject">{data.subject || '\u2014'}</DetailRow>
            {data.templateId && (
              <DetailRow label="Template">
                <span className="font-mono text-xs">{data.templateId}</span>
              </DetailRow>
            )}
            <DetailRow label="Created">
              {format(new Date(data.createdAt), 'MMM d, yyyy HH:mm:ss')}
            </DetailRow>
            {messageId && (
              <DetailRow label="Message ID">
                <span className="block max-w-[220px] truncate text-xs">{messageId}</span>
              </DetailRow>
            )}
            {data.error && (
              <DetailRow label="Error">
                <span className="text-zinc-200">{data.error}</span>
              </DetailRow>
            )}
          </dl>
        </div>

        {/* Event Timeline */}
        <div className="terminal-panel p-5">
          <h2 className="terminal-label mb-3">
            Timeline ({data.events.length})
          </h2>
          {data.events.length === 0 ? (
            <p className="py-4 text-center text-xs text-zinc-500">No events yet</p>
          ) : (
            <ul className="space-y-1">
              {data.events.map((evt) => (
                <li key={evt.id} className="flex items-center gap-3 border-b border-white/10 py-2.5 last:border-0">
                  <StatusBadge status={evt.event.event} />
                  <span className="flex-1 text-xs text-zinc-300">{evt.event.email}</span>
                  <span className="text-[11px] tabular-nums text-zinc-500">
                    {format(new Date(evt.event.timestamp * 1000), 'HH:mm:ss')}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Provider Attempts */}
      {data.providerAttempts && data.providerAttempts.length > 0 && (
        <div className="terminal-panel mb-5 p-5">
          <h2 className="terminal-label mb-4">
            Provider Attempts ({data.providerAttempts.length})
          </h2>
          <div className="overflow-x-auto">
            <table className="terminal-table w-full">
              <thead>
                <tr className="text-left">
                  <th>#</th>
                  <th>Provider</th>
                  <th>Status</th>
                  <th>Message ID</th>
                  <th>Duration</th>
                  <th>Error</th>
                </tr>
              </thead>
              <tbody>
                {data.providerAttempts.map((attempt, i) => (
                  <tr key={i} className="terminal-row">
                    <td className="text-xs text-zinc-500">{i + 1}</td>
                    <td className="font-medium capitalize text-zinc-300">{attempt.provider}</td>
                    <td>
                      {attempt.statusCode ? (
                        <span
                          className={`rounded-md px-1.5 py-0.5 text-xs font-semibold ${
                            attempt.statusCode < 300
                              ? 'bg-white/10 text-white'
                              : attempt.statusCode < 500
                              ? 'bg-white/[0.06] text-zinc-300'
                              : 'bg-white/[0.08] text-zinc-200'
                          }`}
                        >
                          {attempt.statusCode}
                        </span>
                      ) : (
                        <span className="text-zinc-700">null</span>
                      )}
                    </td>
                    <td className="max-w-[160px] truncate text-xs text-zinc-400">
                      {attempt.messageId || 'empty'}
                    </td>
                    <td className="text-xs tabular-nums text-zinc-400">{attempt.durationMs}ms</td>
                    <td className="max-w-[220px] truncate text-xs text-zinc-300">
                      {attempt.error || ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Request Payload */}
      <div className="terminal-panel p-5">
        <h2 className="terminal-label mb-4">Send Intent</h2>
        <JsonViewer data={data.request} />
      </div>
    </div>
  );
}
