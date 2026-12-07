import React, { Suspense, lazy } from "react";

/**
 * React Query Devtools must never ship in production or Vercel preview builds.
 *
 * Vite replaces `import.meta.env.DEV` with `false` at build time, so the dynamic
 * import below is eliminated from production bundles (no CSS-only hide).
 *
 * Prefer importing this module via `@/components/QueryDevtoolsGate` — vite.config
 * also aliases that path to the stub in production as defence in depth.
 */
const DevtoolsLazy = import.meta.env.DEV
  ? lazy(async () => {
      const mod = await import("./QueryDevtoolsGate.dev");
      return { default: mod.QueryDevtoolsGate };
    })
  : null;

export function QueryDevtoolsGate() {
  if (!DevtoolsLazy) return null;
  return (
    <Suspense fallback={null}>
      <DevtoolsLazy />
    </Suspense>
  );
}
