"use client";

import { useEffect } from "react";
import { keepAdminSessionAlive } from "@/app/admin/actions";
import {
  ACTIVITY_STORAGE_KEY,
  IDLE_LOGIN_PATH,
  IDLE_TIMEOUT_MS,
  KEEP_ALIVE_INTERVAL_MS,
} from "@/lib/admin/idle";

const ACTIVITY_EVENTS = ["pointerdown", "keydown", "touchstart", "wheel", "scroll", "input"] as const;
/** How often an open page checks the clock. Phones pause timers in the background, so the page
 * also checks whenever it is shown again. */
const CHECK_EVERY_MS = 30 * 1000;
/** Writes to localStorage at most this often; scrolling fires many events. */
const STORE_EVERY_MS = 15 * 1000;

function readStored(): number {
  try {
    const value = Number(window.localStorage.getItem(ACTIVITY_STORAGE_KEY));
    return Number.isFinite(value) ? value : 0;
  } catch {
    return 0;
  }
}

function store(time: number): void {
  try {
    window.localStorage.setItem(ACTIVITY_STORAGE_KEY, String(time));
  } catch {
    // Private mode or blocked storage: this tab still keeps its own time.
  }
}

/**
 * The browser half of the one-hour idle sign-out (see src/lib/admin/idle.ts). Renders nothing.
 *
 * Taps, typing and scrolling count as activity, in any open admin tab. While the admin is active
 * the server is told every few minutes, so working in one long form keeps the session. After an
 * hour with none, the page goes to the login page, where the server ends the session.
 */
export function IdleSignOut() {
  useEffect(() => {
    let lastActivity = Date.now();
    let lastStored = 0;
    let lastPing = lastActivity; // Loading this page was a request, so the server already knows.
    let leaving = false;
    store(lastActivity);

    function check() {
      if (leaving) return;
      const last = Math.max(lastActivity, readStored());
      if (Date.now() - last > IDLE_TIMEOUT_MS) {
        leaving = true;
        window.location.replace(IDLE_LOGIN_PATH);
      }
    }

    function onActivity() {
      if (leaving) return;
      // Check first: the first tap after the hour must not count as activity that saves the session.
      check();
      if (leaving) return;
      const now = Date.now();
      lastActivity = now;
      if (now - lastStored > STORE_EVERY_MS) {
        lastStored = now;
        store(now);
      }
      if (now - lastPing > KEEP_ALIVE_INTERVAL_MS) {
        lastPing = now;
        keepAdminSessionAlive().catch(() => undefined);
      }
    }

    function onShow() {
      if (document.visibilityState === "visible") check();
    }

    for (const name of ACTIVITY_EVENTS) {
      window.addEventListener(name, onActivity, { passive: true, capture: true });
    }
    document.addEventListener("visibilitychange", onShow);
    window.addEventListener("focus", check);
    window.addEventListener("pageshow", check);
    const timer = window.setInterval(check, CHECK_EVERY_MS);

    return () => {
      for (const name of ACTIVITY_EVENTS) {
        window.removeEventListener(name, onActivity, { capture: true });
      }
      document.removeEventListener("visibilitychange", onShow);
      window.removeEventListener("focus", check);
      window.removeEventListener("pageshow", check);
      window.clearInterval(timer);
    };
  }, []);

  return null;
}
