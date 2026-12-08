'use client';

import { useEffect, useRef } from 'react';
import { API_URL } from '@/lib/api/client';

/** Returns the stored auth token, checking both keys the app uses. */
export function getAuthToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem('token') || localStorage.getItem('auth_token');
}

type Handlers = Record<string, (data: any) => void>;

/**
 * Subscribes to a server-sent-events stream under /api/sse and keeps the
 * connection alive: if the stream drops (network blip, server restart), it
 * reconnects with exponential backoff instead of staying closed until the
 * page is reloaded.
 *
 * @param path      Path below /api/sse, e.g. `notifications` or `tasks/<orgId>`.
 *                  Pass null to stay disconnected.
 * @param handlers  Map of SSE event name → handler receiving the parsed JSON payload.
 * @param onReconnect Called after a dropped connection is re-established, so the
 *                  caller can re-fetch anything it may have missed while offline.
 */
export function useEventStream(path: string | null, handlers: Handlers, onReconnect?: () => void) {
  const handlersRef = useRef(handlers);
  const reconnectRef = useRef(onReconnect);
  handlersRef.current = handlers;
  reconnectRef.current = onReconnect;

  const eventNames = Object.keys(handlers).sort().join(',');

  useEffect(() => {
    if (!path) return;
    const token = getAuthToken();
    if (!token) return;

    let es: EventSource | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;
    let closed = false;
    let hadError = false;

    const connect = () => {
      if (closed) return;
      const sep = path.includes('?') ? '&' : '?';
      es = new EventSource(`${API_URL}/api/sse/${path}${sep}token=${encodeURIComponent(token)}`);

      es.onopen = () => {
        attempt = 0;
        if (hadError) {
          hadError = false;
          reconnectRef.current?.();
        }
      };

      for (const name of eventNames.split(',').filter(Boolean)) {
        es.addEventListener(name, (e) => {
          let data: any = null;
          try { data = JSON.parse((e as MessageEvent).data); } catch { return; }
          handlersRef.current[name]?.(data);
        });
      }

      es.onerror = () => {
        es?.close();
        if (closed) return;
        hadError = true;
        const delay = Math.min(30000, 1000 * 2 ** attempt);
        attempt++;
        retryTimer = setTimeout(connect, delay);
      };
    };

    connect();

    return () => {
      closed = true;
      if (retryTimer) clearTimeout(retryTimer);
      es?.close();
    };
  }, [path, eventNames]);
}

/**
 * Re-fetches data whenever any of the given SSE events arrives (and after a
 * reconnect). Bursts of events are collapsed into one re-fetch.
 */
export function useLiveRefetch(path: string | null, events: string[], refetch: () => void, delayMs = 300) {
  const refetchRef = useRef(refetch);
  refetchRef.current = refetch;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const schedule = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => refetchRef.current(), delayMs);
  };

  const handlers: Handlers = {};
  for (const e of events) handlers[e] = schedule;
  useEventStream(path, handlers, schedule);
}
