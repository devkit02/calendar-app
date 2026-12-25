/// <reference types="svelte" />
/// <reference types="vite/client" />

declare const __APP_VERSION__: string;
declare const __BUILD_TIME__: string;

interface ImportMetaEnv {
  /** The push server, from the deploy workflow; empty when there is none. */
  readonly VITE_PUSH_URL?: string;
}
