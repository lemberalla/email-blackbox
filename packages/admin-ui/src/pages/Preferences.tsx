import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { api } from '../api/client';
import Pagination from '../components/Pagination';

export default function Preferences() {
  const [page, setPage] = useState(1);
  const [newEmail, setNewEmail] = useState('');
  const queryClient = useQueryClient();

  const { data, isLoading, error } = useQuery({
    queryKey: ['preferences', page],
    queryFn: () => api.getPreferences(page),
  });

  const mutation = useMutation({
    mutationFn: api.setPreference,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['preferences'] });
      setNewEmail('');
    },
  });

  const handleOptOut = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEmail.trim()) return;
    mutation.mutate({ email: newEmail.trim(), optedOut: true });
  };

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

  return (
    <div>
      <form onSubmit={handleOptOut} className="terminal-panel mb-6 flex flex-col gap-3 p-4 sm:flex-row">
        <input
          type="email"
          value={newEmail}
          onChange={(e) => setNewEmail(e.target.value)}
          placeholder="email@example.com"
          className="terminal-input flex-1"
          required
        />
        <button
          type="submit"
          disabled={mutation.isPending}
          className="terminal-button"
        >
          Opt Out
        </button>
      </form>

      {data.data.length === 0 ? (
        <div className="terminal-panel p-12 text-center">
          <p className="text-sm text-zinc-500">No preferences configured</p>
        </div>
      ) : (
        <div className="terminal-panel p-5">
          <div className="overflow-x-auto">
            <table className="terminal-table w-full">
              <thead>
                <tr className="text-left">
                  <th>Email</th>
                  <th>Status</th>
                  <th>Updated</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.data.map((pref) => (
                  <tr key={pref.email} className="terminal-row">
                    <td className="text-zinc-100">{pref.email}</td>
                    <td>
                      <span
                        className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ring-1 ring-inset ${
                          pref.optedOut
                            ? 'bg-white/[0.08] text-zinc-200 ring-white/25'
                            : 'bg-white/10 text-white ring-white/30'
                        }`}
                      >
                        {pref.optedOut ? 'Opted Out' : 'Active'}
                      </span>
                    </td>
                    <td className="text-xs text-zinc-500">
                      {format(new Date(pref.updatedAt), 'MMM d, yyyy HH:mm')}
                    </td>
                    <td>
                      <button
                        onClick={() =>
                          mutation.mutate({ email: pref.email, optedOut: !pref.optedOut })
                        }
                        className="rounded-md border border-white/15 bg-white/[0.06] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:border-white/40 hover:bg-white/15"
                      >
                        {pref.optedOut ? 'Re-enable' : 'Opt Out'}
                      </button>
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
