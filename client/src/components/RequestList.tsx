import { useEffect, useState } from 'react';
import { Radio, Search, X } from 'lucide-react';
import type { WebhookRequest } from '../types';
import { formatBytes, formatRelativeTime, getRequestPreview } from '../utils/format';
import { MethodBadge } from './MethodBadge';

const METHOD_FILTERS = ['ALL', 'POST', 'GET', 'PUT', 'PATCH', 'DELETE'] as const;

interface RequestListProps {
  requests: WebhookRequest[];
  selectedId: string | null;
  searchQuery: string;
  searchInputRef: (element: HTMLInputElement | null) => void;
  methodFilter: string;
  recentArrivalId: string | null;
  loading: boolean;
  onSearchChange: (value: string) => void;
  onMethodFilterChange: (method: string) => void;
  onSelect: (id: string) => void;
}

export function RequestList({
  requests,
  selectedId,
  searchQuery,
  searchInputRef,
  methodFilter,
  recentArrivalId,
  loading,
  onSearchChange,
  onMethodFilterChange,
  onSelect,
}: RequestListProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Refresh relative timestamps gently every 15s
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <aside className="flex flex-col h-full bg-[#0E0E12] border-r border-white/10 min-w-0">
      {/* Search & method filters */}
      <div className="p-3 border-b border-white/[0.08] space-y-2.5 shrink-0">
        <div className="relative">
          <Search className="h-3.5 w-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            ref={searchInputRef}
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search event, body, header, IP…"
            className="w-full h-9 py-1.5 pl-9 pr-8 rounded-lg border border-white/10 bg-[#111115] text-[12.5px] text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-emerald-500/40 focus:ring-1 focus:ring-emerald-500/20 transition-colors"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-200 p-0.5"
              aria-label="Clear search"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {METHOD_FILTERS.map((method) => {
            const active = methodFilter === method;
            return (
              <button
                key={method}
                type="button"
                onClick={() => onMethodFilterChange(method)}
                className={`px-2 py-0.5 rounded-md text-[10.5px] font-mono font-medium transition-colors border ${
                  active
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                    : 'bg-white/[0.02] text-zinc-400 border-white/[0.07] hover:text-zinc-200 hover:bg-white/[0.06]'
                }`}
              >
                {method}
              </button>
            );
          })}
        </div>
      </div>

      {/* Feed count strip */}
      <div className="px-3.5 py-1.5 border-b border-white/[0.06] flex items-center justify-between text-[11px] text-zinc-500 shrink-0 bg-[#0B0B0F]">
        <span className="flex items-center gap-1.5 font-medium">
          <Radio className="h-3 w-3 text-emerald-500/80" />
          Incoming Feed
        </span>
        <span className="font-mono">
          {requests.length} {requests.length === 1 ? 'request' : 'requests'}
        </span>
      </div>

      {/* Scrollable feed */}
      <div className="flex-1 overflow-y-auto divide-y divide-white/[0.05]">
        {loading && requests.length === 0 ? (
          <div className="p-4 space-y-2.5">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-16 rounded-lg bg-white/[0.03] border border-white/[0.05] animate-pulse"
              />
            ))}
          </div>
        ) : requests.length === 0 ? (
          <div className="p-6 text-center mt-8">
            <p className="text-[13px] font-medium text-zinc-300">
              {searchQuery || methodFilter !== 'ALL'
                ? 'No matching requests'
                : 'Waiting for webhooks…'}
            </p>
            <p className="text-[12px] text-zinc-500 mt-1 leading-relaxed">
              {searchQuery || methodFilter !== 'ALL'
                ? 'Try clearing your search or switching method filters.'
                : 'Send any HTTP request to your webhook URL or fire a mock template.'}
            </p>
          </div>
        ) : (
          requests.map((req) => {
            const isSelected = req.id === selectedId;
            const isFresh = req.id === recentArrivalId;
            const preview = getRequestPreview(req);

            return (
              <button
                key={req.id}
                type="button"
                onClick={() => onSelect(req.id)}
                className={`w-full text-left px-3.5 py-3 transition-colors relative group ${
                  isFresh ? 'animate-slide-in' : ''
                } ${
                  isSelected
                    ? 'bg-white/[0.07]'
                    : 'hover:bg-white/[0.035]'
                }`}
              >
                {isSelected && (
                  <span className="absolute left-0 top-0 bottom-0 w-[2px] bg-emerald-400" />
                )}

                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <MethodBadge method={req.method} />
                    <span className="text-[11px] font-mono text-zinc-500 truncate">
                      {req.ip}
                    </span>
                  </div>
                  <span className="text-[10.5px] font-mono text-zinc-500 shrink-0">
                    {formatRelativeTime(req.createdAt, nowMs)}
                  </span>
                </div>

                <p className="mt-1.5 text-[12.5px] font-mono text-zinc-200 truncate group-hover:text-white">
                  {preview}
                </p>

                <div className="mt-1.5 flex items-center justify-between gap-2 text-[10.5px] text-zinc-500">
                  <span className="truncate font-mono">{req.contentType.split(';')[0]}</span>
                  <span className="font-mono shrink-0 text-zinc-400">
                    {formatBytes(req.sizeBytes)}
                  </span>
                </div>
              </button>
            );
          })
        )}
      </div>

      {/* Keyboard hint */}
      <div className="hidden md:flex items-center justify-between px-3.5 py-2 border-t border-white/[0.07] bg-[#0B0B0F] text-[10.5px] text-zinc-500 shrink-0">
        <span>Navigate feed</span>
        <span className="flex items-center gap-1 font-mono">
          <kbd className="px-1.5 py-0.5 rounded bg-white/[0.06] border border-white/10 text-zinc-300">
            ↑
          </kbd>
          <kbd className="px-1.5 py-0.5 rounded bg-white/[0.06] border border-white/10 text-zinc-300">
            ↓
          </kbd>
        </span>
      </div>
    </aside>
  );
}
