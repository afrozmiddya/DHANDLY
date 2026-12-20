"use client";
import { useEffect } from "react";

const sessionEvent = "dhandly:session-change";

export function notifySessionChange() {
  try { localStorage.setItem(sessionEvent, crypto.randomUUID()); } catch { /* restricted storage */ }
  if (typeof BroadcastChannel !== "undefined") {
    const channel = new BroadcastChannel(sessionEvent);
    channel.postMessage("changed");
    channel.close();
  }
}

export function useSessionSync() {
  useEffect(() => {
    function leave() {
      document.body.style.visibility = "hidden";
      window.location.replace("/login");
    }
    function receive(event: StorageEvent) {
      if (event.key === sessionEvent) leave();
    }
    function restore(event: PageTransitionEvent) {
      if (event.persisted) window.location.reload();
    }
    function hide(event: PageTransitionEvent) {
      if (event.persisted) document.body.style.visibility = "hidden";
    }
    const channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(sessionEvent);
    channel?.addEventListener("message", leave);
    window.addEventListener("storage", receive);
    window.addEventListener("pageshow", restore);
    window.addEventListener("pagehide", hide);
    return () => {
      channel?.close();
      window.removeEventListener("storage", receive);
      window.removeEventListener("pageshow", restore);
      window.removeEventListener("pagehide", hide);
    };
  }, []);
}

export async function signOutEveryTab() {
  try {
    const result = await fetch("/api/auth/logout", { method: "POST" });
    if (!result.ok) throw new Error();
    notifySessionChange();
    window.location.replace("/login");
  } catch {
    window.alert("Sign out failed. Check your connection and try again.");
  }
}
