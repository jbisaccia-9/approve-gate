"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

const BASE_MS = 1000;
const MAX_MS = 30_000;

/**
 * Live updates by polling a small version counter, not the items. When the
 * counter moves, the page re-renders on the server, so nonces and hashes only
 * ever arrive inside server-rendered HTML.
 *
 * Backoff: every failed poll doubles the wait (1s, 2s, 4s ... capped at 30s);
 * one success resets it to 1s. A hidden tab doesn't poll at all, and it checks
 * again as soon as it becomes visible.
 */
export function LiveRefresh({ version }: { version: number }) {
  const router = useRouter();
  const [retryIn, setRetryIn] = useState<number | null>(null);

  useEffect(() => {
    let delay = BASE_MS;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;

    const schedule = (ms: number) => {
      if (!stopped) timer = setTimeout(tick, ms);
    };

    async function tick() {
      if (document.hidden) return; // resumed by the visibilitychange listener
      try {
        const res = await fetch("/api/version", { cache: "no-store" });
        if (!res.ok) throw new Error(String(res.status));
        const body = (await res.json()) as { version: number };
        delay = BASE_MS;
        setRetryIn(null);
        if (body.version !== version) {
          router.refresh();
          return; // the refreshed page mounts this effect again with the new version
        }
      } catch {
        delay = Math.min(delay * 2, MAX_MS);
        setRetryIn(delay);
      }
      schedule(delay);
    }

    const onVisible = () => {
      if (!document.hidden) {
        clearTimeout(timer);
        void tick();
      }
    };

    document.addEventListener("visibilitychange", onVisible);
    schedule(delay);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [version, router]);

  return (
    <span className={retryIn ? "live offline" : "live"} data-testid="live">
      {retryIn ? `offline, retrying in ${Math.round(retryIn / 1000)}s` : "live"}
    </span>
  );
}
