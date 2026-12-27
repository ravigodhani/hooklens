import { useCallback, useEffect, useRef, useState } from 'react';
import {
  clearSessionRequests,
  createSession,
  deleteRequest,
  fetchSessionRequests,
  fetchTemplates,
  getPublicWebhookUrl,
  sendTemplateWebhook,
} from './api';
import { EmptyState } from './components/EmptyState';
import { Header } from './components/Header';
import { RequestInspector } from './components/RequestInspector';
import { RequestList } from './components/RequestList';
import { ToastContainer } from './components/ToastContainer';
import { useSocket } from './hooks/useSocket';
import type {
  InspectorTab,
  ToastItem,
  WebhookRequest,
  WebhookTemplate,
} from './types';

const STORAGE_KEY = 'hooklens_active_session';

function getInitialSessionId(): string | null {
  const params = new URLSearchParams(window.location.search);
  const fromUrl = params.get('session');
  if (fromUrl && fromUrl.trim()) return fromUrl.trim();
  const fromStorage = window.localStorage.getItem(STORAGE_KEY);
  return fromStorage && fromStorage.trim() ? fromStorage.trim() : null;
}

function persistSessionId(sessionId: string): void {
  window.localStorage.setItem(STORAGE_KEY, sessionId);
  const url = new URL(window.location.href);
  url.searchParams.set('session', sessionId);
  window.history.replaceState({}, '', url.toString());
}

function matchesFilters(
  req: WebhookRequest,
  methodFilter: string,
  searchQuery: string
): boolean {
  if (methodFilter !== 'ALL' && req.method.toUpperCase() !== methodFilter.toUpperCase()) {
    return false;
  }
  const q = searchQuery.trim().toLowerCase();
  if (!q) return true;
  const haystack = [
    req.method,
    req.path,
    req.eventName || '',
    req.ip,
    req.rawBody,
    JSON.stringify(req.headers),
    JSON.stringify(req.query),
  ]
    .join(' ')
    .toLowerCase();
  return haystack.includes(q);
}

export default function App() {
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [requests, setRequests] = useState<WebhookRequest[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<InspectorTab>('body');
  const [searchQuery, setSearchQuery] = useState('');
  const  searchInputRef = useRef<HTMLInputElement | null>(null);
  const [methodFilter, setMethodFilter] = useState('ALL');
  const [templates, setTemplates] = useState<WebhookTemplate[]>([]);
  const [loadingRequests, setLoadingRequests] = useState(true);
  const [creatingSession, setCreatingSession] = useState(false);
  const [sendingTemplateId, setSendingTemplateId] = useState<string | null>(null);
  const [clearing, setClearing] = useState(false);
  const [recentArrivalId, setRecentArrivalId] = useState<string | null>(null);
  const [mobileShowInspector, setMobileShowInspector] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const filtersRef = useRef({ methodFilter, searchQuery });
  filtersRef.current = { methodFilter, searchQuery };

  const notify = useCallback(
    (type: ToastItem['type'], title: string, description?: string) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, type, title, description }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, 3400);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const webhookUrl = sessionId ? getPublicWebhookUrl(sessionId) : null;
  const selectedRequest = requests.find((r) => r.id === selectedId) || null;

  // Bootstrap session + templates on first load
  useEffect(() => {
    let active = true;

    async function init() {
      const existingId = getInitialSessionId();
      try {
        if (existingId) {
          if (active) {
            setSessionId(existingId);
            persistSessionId(existingId);
          }
        } else {
          const created = await createSession();
          if (active) {
            setSessionId(created.sessionId);
            persistSessionId(created.sessionId);
          }
        }
      } catch (err) {
        if (active) {
          notify(
            'error',
            'Failed to initialize session',
            err instanceof Error ? err.message : 'Is the backend server running?'
          );
          setLoadingRequests(false);
        }
      }

      try {
        const list = await fetchTemplates();
        if (active) setTemplates(list);
      } catch {
        // Non-fatal: templates dropdown simply stays disabled
      }
    }

    init();
    return () => {
      active = false;
    };
  }, [notify]);

  // Fetch requests whenever session or filters change
  useEffect(() => {
    if (!sessionId) return;
    let active = true;
    const timer = window.setTimeout(async () => {
      setLoadingRequests(true);
      try {
        const items = await fetchSessionRequests(sessionId, {
          method: methodFilter,
          search: searchQuery,
        });
        if (!active) return;
        setRequests(items);
        setSelectedId((current) => {
          if (current && items.some((item) => item.id === current)) return current;
          return items[0]?.id ?? null;
        });
      } catch (err) {
        if (active) {
          notify(
            'error',
            'Could not load requests',
            err instanceof Error ? err.message : undefined
          );
        }
      } finally {
        if (active) setLoadingRequests(false);
      }
    }, searchQuery ? 180 : 0);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [sessionId, methodFilter, searchQuery, notify]);

  // Live Socket.io updates
  const handleWebhookReceived = useCallback((record: WebhookRequest) => {
    const { methodFilter: activeMethod, searchQuery: activeSearch } = filtersRef.current;
    if (!matchesFilters(record, activeMethod, activeSearch)) {
      return;
    }

    setRequests((prev) => {
      if (prev.some((item) => item.id === record.id)) return prev;
      return [record, ...prev];
    });
    setSelectedId((current) => current ?? record.id);
    setRecentArrivalId(record.id);
    window.setTimeout(() => {
      setRecentArrivalId((current) => (current === record.id ? null : current));
    }, 900);
  }, []);

  const handleRequestDeleted = useCallback((deletedId: string) => {
    setRequests((prev) => {
      const next = prev.filter((item) => item.id !== deletedId);
      setSelectedId((current) => (current === deletedId ? next[0]?.id ?? null : current));
      return next;
    });
  }, []);

  const handleRequestsCleared = useCallback(() => {
    setRequests([]);
    setSelectedId(null);
    setMobileShowInspector(false);
  }, []);

  const socketStatus = useSocket({
    sessionId,
    onWebhookReceived: handleWebhookReceived,
    onRequestDeleted: handleRequestDeleted,
    onRequestsCleared: handleRequestsCleared,
  });

  // Keyboard navigation (Up / Down arrows)
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        target?.isContentEditable
      ) {
        return;
      }
      if (
        event.key === '/' &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey
      ) {
        const searchInput = searchInputRef.current;

        if (searchInput && searchInput.offsetParent !== null) {
          event.preventDefault();
          searchInput.focus();
          return;
        }
      }

      if (requests.length === 0) return;
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;

      event.preventDefault();
      const idx = requests.findIndex((r) => r.id === selectedId);
      if (event.key === 'ArrowDown') {
        const nextIdx = idx < 0 ? 0 : Math.min(idx + 1, requests.length - 1);
        setSelectedId(requests[nextIdx].id);
      } else {
        const prevIdx = idx <= 0 ? 0 : idx - 1;
        setSelectedId(requests[prevIdx].id);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [requests, selectedId]);

  const handleNewSession = async () => {
    setCreatingSession(true);
    try {
      const created = await createSession();
      setSessionId(created.sessionId);
      persistSessionId(created.sessionId);
      setRequests([]);
      setSelectedId(null);
      setSearchQuery('');
      setMethodFilter('ALL');
      setMobileShowInspector(false);
      notify('success', 'New webhook session created', created.webhookPath);
    } catch (err) {
      notify(
        'error',
        'Failed to create session',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setCreatingSession(false);
    }
  };

  const handleSendTemplate = async (template: WebhookTemplate) => {
    if (!sessionId) return;
    setSendingTemplateId(template.id);
    try {
      const result = await sendTemplateWebhook(sessionId, template);
      setSelectedId(result.id);
      setActiveTab('body');
      setMobileShowInspector(true);
      notify('success', `Sent ${template.provider} test webhook`, template.event);
    } catch (err) {
      notify(
        'error',
        'Failed to send test webhook',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setSendingTemplateId(null);
    }
  };

  const handleClearAll = async () => {
    if (!sessionId || requests.length === 0) return;
    setClearing(true);
    try {
      const { deleted } = await clearSessionRequests(sessionId);
      setRequests([]);
      setSelectedId(null);
      setMobileShowInspector(false);
      notify('info', `Cleared ${deleted} captured ${deleted === 1 ? 'request' : 'requests'}`);
    } catch (err) {
      notify(
        'error',
        'Failed to clear requests',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setClearing(false);
    }
  };

  const handleDeleteOne = async (id: string) => {
    try {
      await deleteRequest(id);
      handleRequestDeleted(id);
      notify('info', 'Request deleted');
    } catch (err) {
      notify(
        'error',
        'Failed to delete request',
        err instanceof Error ? err.message : undefined
      );
    }
  };

  const handleSelectRequest = (id: string) => {
    setSelectedId(id);
    setMobileShowInspector(true);
  };

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-[#0A0A0C] text-zinc-100">
      <Header
        webhookUrl={webhookUrl}
        socketStatus={socketStatus}
        templates={templates}
        sendingTemplateId={sendingTemplateId}
        requestCount={requests.length}
        onCopyUrl={() => notify('success', 'Webhook URL copied to clipboard')}
        onNewSession={handleNewSession}
        onSendTemplate={handleSendTemplate}
        onClearAll={handleClearAll}
        creatingSession={creatingSession}
        clearing={clearing}
      />

      {/* Full-viewport 2-column split layout */}
      <main className="flex-1 min-h-0 flex overflow-hidden">
        {/* Left Sidebar: Incoming Feed */}
        <div
          className={`w-full md:w-[320px] lg:w-[360px] xl:w-[390px] shrink-0 h-full min-h-0 ${
            mobileShowInspector && selectedRequest ? 'hidden md:block' : 'block'
          }`}
        >
          <RequestList
            requests={requests}
            selectedId={selectedId}
            searchQuery={searchQuery}
            searchInputRef={(element) => {
             searchInputRef.current = element;
            }}
            methodFilter={methodFilter}
            recentArrivalId={recentArrivalId}
            loading={loadingRequests}
            onSearchChange={setSearchQuery}
            onMethodFilterChange={setMethodFilter}
            onSelect={handleSelectRequest}
          />
        </div>

        {/* Right Panel: Inspector or Empty State */}
        <div
          className={`flex-1 min-w-0 h-full min-h-0 ${
            mobileShowInspector && selectedRequest ? 'block' : 'hidden md:block'
          }`}
        >
          {selectedRequest ? (
            <RequestInspector
              request={selectedRequest}
              activeTab={activeTab}
              activeWebhookUrl={webhookUrl}
              onTabChange={setActiveTab}
              onDelete={handleDeleteOne}
              onBackMobile={() => setMobileShowInspector(false)}
              onNotify={notify}
            />
          ) : (
            <EmptyState
              webhookUrl={webhookUrl}
              firstTemplate={templates[0] ?? null}
              sending={Boolean(sendingTemplateId)}
              onSendTest={handleSendTemplate}
              onNotify={notify}
            />
          )}
        </div>
      </main>

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
