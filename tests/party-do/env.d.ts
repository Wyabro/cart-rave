/// <reference types="@cloudflare/vitest-plugin/types" />

declare module "cloudflare:workers" {
  interface Env {
    CartRaveServer: DurableObjectNamespace;
    MATCH_DIRECTORY: DurableObjectNamespace;
    ERROR_LOG: DurableObjectNamespace;
    ANALYTICS_LOG: DurableObjectNamespace;
    CAPTURE_LOG: DurableObjectNamespace;
    ASSETS?: Fetcher;
  }
}
