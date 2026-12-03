import type { UserProfile } from '@bulgarium/shared';

const TOKEN_KEY = 'bulgarium_auth_token';

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

/** Absolute API origin when the client and server are deployed separately. */
const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '');

export async function apiRequest<T>(
  path: string,
  options?: { method?: string; body?: unknown; token?: string | null }
): Promise<T> {
  const token = options?.token !== undefined ? options.token : getStoredToken();
  const headers: Record<string, string> = {};
  if (options?.body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}${path}`, {
    method: options?.method ?? 'GET',
    headers,
    body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error ?? `Грешка ${res.status}`);
  }
  return data as T;
}

export class GameSocketClient {
  private ws: WebSocket | null = null;
  private listeners = new Set<(msg: Record<string, unknown>) => void>();
  private token: string | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private closedManually = false;
  /** Messages issued while the socket is still connecting (e.g. right after login). */
  private outbox: Record<string, unknown>[] = [];

  connect(token: string): void {
    this.token = token;
    this.closedManually = false;
    this.openSocket();
  }

  private openSocket(): void {
    if (!this.token) return;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    const explicit = (import.meta.env.VITE_WS_URL ?? '').replace(/\/$/, '');
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsBase = explicit || `${proto}//${window.location.host}`;
    const wsUrl = `${wsBase}/ws?token=${encodeURIComponent(this.token)}`;
    const ws = new WebSocket(wsUrl);
    this.ws = ws;

    ws.onopen = () => {
      const queued = this.outbox;
      this.outbox = [];
      for (const message of queued) {
        if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message));
      }
    };

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
        for (const fn of this.listeners) fn(msg);
      } catch {
        // ignore malformed frame
      }
    };

    ws.onclose = () => {
      this.ws = null;
      if (!this.closedManually && this.token) {
        this.reconnectTimer = setTimeout(() => this.openSocket(), 1500);
      }
    };
  }

  disconnect(): void {
    this.closedManually = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.ws?.close();
    this.ws = null;
    this.outbox = [];
  }

  send(payload: Record<string, unknown>): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
      return;
    }
    // Keep the intent alive until the socket opens (initial handshake or a
    // reconnect); cap it so a stalled connection cannot grow memory without bound.
    if (this.token && this.outbox.length < 32) {
      this.outbox.push(payload);
    }
  }

  subscribe(fn: (msg: Record<string, unknown>) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
}

export const gameSocket = new GameSocketClient();
export type { UserProfile };
