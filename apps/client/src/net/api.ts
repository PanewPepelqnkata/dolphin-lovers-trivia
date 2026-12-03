import type { UserProfile } from '@bulgarium/shared';

const TOKEN_KEY = 'bulgarium_auth_token';
const ROOM_KEY = 'bulgarium_room_code';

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
  /** Room we are sitting in, so a reconnect can silently rejoin it. */
  private activeRoomCode: string | null =
    typeof localStorage !== 'undefined' ? localStorage.getItem(ROOM_KEY) : null;
  private heartbeat: ReturnType<typeof setInterval> | null = null;
  private lastPongAt = 0;
  /** True while a reconnect is silently re-joining the previous room. */
  private autoRejoinPending = false;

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
      this.lastPongAt = Date.now();
      this.startHeartbeat();
      // A dropped lobby socket used to look like "room not found" for everyone.
      if (this.activeRoomCode) {
        this.autoRejoinPending = true;
        ws.send(JSON.stringify({ type: 'room:join', roomCode: this.activeRoomCode }));
      }
      const queued = this.outbox;
      this.outbox = [];
      for (const message of queued) {
        if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message));
      }
    };

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
        if (msg.type === 'match:pong') this.lastPongAt = Date.now();
        // A failed silent rejoin means the room is gone (restart/deploy/expiry).
        // Tell the app so it stops showing a lobby with a dead invite code.
        if (this.autoRejoinPending && msg.type === 'error') {
          this.autoRejoinPending = false;
          this.activeRoomCode = null;
          this.persistRoomCode();
          for (const fn of this.listeners) fn({ type: 'room:lost' });
          return;
        }
        if (this.autoRejoinPending && msg.type === 'room:state') this.autoRejoinPending = false;
        if (msg.type === 'room:state' && msg.room) {
          this.activeRoomCode = String((msg.room as { roomCode?: string }).roomCode ?? '') || null;
          this.persistRoomCode();
        } else if (msg.type === 'match:state' || msg.type === 'match:ended') {
          this.activeRoomCode = null;
          this.persistRoomCode();
        }
        for (const fn of this.listeners) fn(msg);
      } catch {
        // ignore malformed frame
      }
    };

    ws.onclose = () => {
      this.ws = null;
      this.stopHeartbeat();
      if (!this.closedManually && this.token) {
        this.reconnectTimer = setTimeout(() => this.openSocket(), 1500);
      }
    };
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.heartbeat = setInterval(() => {
      if (this.ws?.readyState !== WebSocket.OPEN) return;
      // No pong for 25s means a dead proxy path: force a reconnect.
      if (Date.now() - this.lastPongAt > 25_000) {
        this.ws.close();
        return;
      }
      this.ws.send(JSON.stringify({ type: 'match:ping', ts: Date.now() }));
    }, 10_000);
  }

  private stopHeartbeat(): void {
    if (this.heartbeat) {
      clearInterval(this.heartbeat);
      this.heartbeat = null;
    }
  }

  disconnect(): void {
    this.closedManually = true;
    this.activeRoomCode = null;
    this.persistRoomCode();
    this.stopHeartbeat();
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.ws?.close();
    this.ws = null;
    this.outbox = [];
  }

  /** Leaves the private room on purpose, so a reconnect will not rejoin it. */
  leaveRoom(): void {
    this.activeRoomCode = null;
    this.persistRoomCode();
    this.send({ type: 'room:leave' });
  }

  private persistRoomCode(): void {
    try {
      if (this.activeRoomCode) localStorage.setItem(ROOM_KEY, this.activeRoomCode);
      else localStorage.removeItem(ROOM_KEY);
    } catch {
      // storage unavailable: reconnect still works within the same page session
    }
  }

  getRoomCode(): string | null {
    return this.activeRoomCode;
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
