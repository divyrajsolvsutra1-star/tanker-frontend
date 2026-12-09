import { useEffect, useRef } from "react";
import { DATA_CHANGED_EVENT } from "@/lib/api";

interface AutoRefreshOptions {
  /** Poll every N ms while the tab is visible. 0 disables polling. */
  intervalMs?: number;
  /** Refresh when another screen writes data. */
  onDataChange?: boolean;
  /** Refresh when the tab/window regains focus. */
  onFocus?: boolean;
  enabled?: boolean;
}

/**
 * Keeps a screen in sync with the server: re-runs `refresh` when data is
 * written anywhere in the app, when the tab regains focus, and on a poll
 * while the tab is visible. Polling pauses on hidden tabs so a background
 * tab does not keep hitting the API.
 */
let lastSelfHandledAt = 0;

/**
 * Marks that the active view just reloaded its own data after saving, so the
 * echoed DATA_CHANGED_EVENT from that same write does not reload twice.
 */
export function markDataChangeHandled() {
  lastSelfHandledAt = Date.now();
}

export function useAutoRefresh(
  refresh: () => void | Promise<unknown>,
  { intervalMs = 60_000, onDataChange = true, onFocus = true, enabled = true }: AutoRefreshOptions = {},
) {
  // Held in a ref so changing callback identity does not resubscribe.
  const refreshRef = useRef(refresh);
  const inFlightRef = useRef(false);
  useEffect(() => {
    refreshRef.current = refresh;
  }, [refresh]);

  useEffect(() => {
    if (!enabled || typeof window === "undefined") return;

    const run = () => {
      if (inFlightRef.current) return;
      inFlightRef.current = true;
      Promise.resolve(refreshRef.current()).finally(() => {
        inFlightRef.current = false;
      });
    };

    const handleDataChange = () => {
      if (Date.now() - lastSelfHandledAt < 500) return;
      run();
    };

    const handleVisibility = () => {
      if (document.visibilityState === "visible") run();
    };

    if (onDataChange) window.addEventListener(DATA_CHANGED_EVENT, handleDataChange);
    if (onFocus) {
      window.addEventListener("focus", run);
      document.addEventListener("visibilitychange", handleVisibility);
    }

    let timer: ReturnType<typeof setInterval> | undefined;
    if (intervalMs > 0) {
      timer = setInterval(() => {
        if (document.visibilityState === "visible") run();
      }, intervalMs);
    }

    return () => {
      if (onDataChange) window.removeEventListener(DATA_CHANGED_EVENT, handleDataChange);
      if (onFocus) {
        window.removeEventListener("focus", run);
        document.removeEventListener("visibilitychange", handleVisibility);
      }
      if (timer) clearInterval(timer);
    };
  }, [enabled, intervalMs, onDataChange, onFocus]);
}
