import type { D1Migration } from "@cloudflare/vitest-pool-workers";
import type { Bindings } from "../src/tipos";

declare global {
  namespace Cloudflare {
    interface Env extends Bindings {
      MIGRACOES: D1Migration[];
    }
  }
}
export {};
