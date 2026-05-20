import { Link } from 'react-router-dom';
import { format } from 'date-fns';
import type { EmailTrace } from '../api/client';
import StatusBadge from './StatusBadge';

interface LogTableProps {
  logs: EmailTrace[];
}

export default function LogTable({ logs }: LogTableProps) {
  return (
    <div className="overflow-x-auto">
      <table className="terminal-table w-full">
        <thead>
          <tr className="text-left">
            <th>Time</th>
            <th>Status</th>
            <th>Provider</th>
            <th>From</th>
            <th>To</th>
            <th>Subject</th>
            <th>ID</th>
          </tr>
        </thead>
        <tbody>
          {logs.map((log) => (
            <tr key={log.id} className="terminal-row">
              <td className="whitespace-nowrap text-zinc-500">
                {format(new Date(log.createdAt), 'MMM d, HH:mm:ss')}
              </td>
              <td>
                <StatusBadge status={log.status} />
              </td>
              <td className="text-xs capitalize text-zinc-400">
                {log.provider || 'null'}
              </td>
              <td className="max-w-[140px] truncate text-zinc-100">{log.from}</td>
              <td className="max-w-[180px] truncate text-zinc-100">
                {log.recipients.join(', ')}
              </td>
              <td className="max-w-[220px] truncate text-zinc-300">
                {log.subject || log.templateId || 'empty'}
              </td>
              <td>
                <Link
                  to={`/traces/${log.id}`}
                  className="rounded-md border border-white/15 bg-white/[0.06] px-2 py-1 text-xs text-white transition-colors hover:border-white/40 hover:bg-white/15"
                >
                  {log.id.slice(0, 12)}
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
