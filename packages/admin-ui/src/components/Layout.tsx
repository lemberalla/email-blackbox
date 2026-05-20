import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useState } from 'react';
import { setAdminKey } from '../api/client';

const navItems = [
  {
    to: '/',
    label: 'Dashboard',
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="3" width="7" height="7" rx="1" />
        <rect x="14" y="3" width="7" height="7" rx="1" />
        <rect x="3" y="14" width="7" height="7" rx="1" />
        <rect x="14" y="14" width="7" height="7" rx="1" />
      </svg>
    ),
  },
  {
    to: '/traces',
    label: 'Traces',
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
        <polyline points="22,6 12,13 2,6" />
      </svg>
    ),
  },
  {
    to: '/events',
    label: 'Events',
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
      </svg>
    ),
  },
  {
    to: '/preferences',
    label: 'Preferences',
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="3" />
        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
      </svg>
    ),
  },
];

function ApiKeyModal({ onSubmit }: { onSubmit: (key: string) => void }) {
  const [key, setKey] = useState('');
  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-md flex items-center justify-center z-50 px-4">
      <div className="terminal-panel w-full max-w-md overflow-hidden">
        <div className="flex h-10 items-center gap-2 border-b border-white/10 bg-white/[0.03] px-4">
          <span className="h-2.5 w-2.5 rounded-full bg-zinc-700" />
          <span className="h-2.5 w-2.5 rounded-full bg-zinc-500" />
          <span className="h-2.5 w-2.5 rounded-full bg-zinc-300" />
          <span className="ml-3 text-[11px] uppercase tracking-wider text-zinc-500">secure shell</span>
        </div>
        <div className="p-6">
          <div className="mb-5 flex h-10 w-10 items-center justify-center rounded-md border border-white/20 bg-white/[0.06] text-white">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
              <path d="M7 11V7a5 5 0 0 1 10 0v4" />
            </svg>
          </div>
          <h2 className="mb-1 text-lg font-semibold text-white">Admin Access</h2>
          <p className="mb-5 text-sm text-zinc-500">blackbox login requires admin bearer token</p>
          <form onSubmit={(e) => { e.preventDefault(); if (key.trim()) onSubmit(key.trim()); }}>
            <input
              type="password"
              value={key}
              onChange={(e) => setKey(e.target.value)}
              placeholder="admin-xxxxx"
              autoFocus
              className="terminal-input w-full"
            />
            <button
              type="submit"
              className="terminal-button mt-3 w-full"
            >
              Continue
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

export default function Layout() {
  const [keySet, setKeySet] = useState(!!localStorage.getItem('admin_api_key'));
  const location = useLocation();

  const pageTitle = navItems.find(
    (item) => item.to === '/' ? location.pathname === '/' : location.pathname.startsWith(item.to)
  )?.label || '';

  if (!keySet) {
    return (
      <ApiKeyModal
        onSubmit={(key) => {
          setAdminKey(key);
          setKeySet(true);
        }}
      />
    );
  }

  return (
    <div className="flex min-h-screen text-white">
      {/* Sidebar */}
      <aside className="fixed z-20 flex h-full w-[76px] flex-col items-center border-r border-white/10 bg-black/95 py-5">
        <div className="mb-8 flex h-11 w-11 items-center justify-center rounded-lg border border-white/25 bg-white/[0.06] text-white shadow-[0_0_24px_rgba(255,255,255,0.08)]">
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
            <polyline points="22,6 12,13 2,6" />
          </svg>
        </div>

        <nav className="flex flex-1 flex-col items-center gap-2">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              title={item.label}
              className={({ isActive }) =>
                `flex h-11 w-11 items-center justify-center rounded-lg border transition-all duration-150 ${
                  isActive
                    ? 'border-white/40 bg-white/10 text-white shadow-[0_0_22px_rgba(255,255,255,0.08)]'
                    : 'border-transparent text-zinc-600 hover:border-white/20 hover:bg-white/[0.06] hover:text-white'
                }`
              }
            >
              {item.icon}
            </NavLink>
          ))}
        </nav>

        <button
          onClick={() => {
            localStorage.removeItem('admin_api_key');
            setKeySet(false);
          }}
          title="Sign out"
          className="flex h-11 w-11 items-center justify-center rounded-lg border border-transparent text-zinc-600 transition-all duration-150 hover:border-white/20 hover:bg-white/[0.06] hover:text-white"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
            <polyline points="16 17 21 12 16 7" />
            <line x1="21" y1="12" x2="9" y2="12" />
          </svg>
        </button>
      </aside>

      {/* Main */}
      <div className="ml-[76px] flex-1">
        <header className="sticky top-0 z-10 flex h-16 items-center justify-between border-b border-white/10 bg-black/80 px-6 backdrop-blur-xl">
          <div>
            <p className="text-[11px] uppercase tracking-wider text-zinc-600">blackbox@relay:~$</p>
            <h1 className="text-sm font-semibold tracking-tight text-white">{pageTitle.toLowerCase()}</h1>
          </div>
          <div className="hidden items-center gap-3 text-[11px] text-zinc-500 md:flex">
            <span className="h-2 w-2 rounded-full bg-white shadow-[0_0_16px_rgba(255,255,255,0.55)]" />
            <span>live tail</span>
            <span className="text-zinc-700">/</span>
            <span>{new Date().toLocaleTimeString()}</span>
          </div>
        </header>

        <main className="max-w-[1420px] px-4 py-6 sm:px-6 lg:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
