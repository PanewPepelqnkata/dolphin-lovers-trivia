/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Absolute base for REST calls, e.g. https://api.example.com (empty = same origin). */
  readonly VITE_API_BASE_URL?: string;
  /** Absolute ws(s) base for the game socket, e.g. wss://api.example.com (empty = same origin). */
  readonly VITE_WS_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
