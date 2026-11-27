/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_MARINE_MODE?: string;
  readonly VITE_MARINE_AGENT_API_BASE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
