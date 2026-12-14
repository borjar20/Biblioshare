"use client";
import { useState, useSyncExternalStore } from "react";

function subscribe(update: () => void) {
  window.addEventListener("storage", update);
  window.addEventListener("biblioshare:library", update);
  return () => {
    window.removeEventListener("storage", update);
    window.removeEventListener("biblioshare:library", update);
  };
}
function server() {
  return null;
}
export function useLibrarySetting<T>(key: string, parse: (s: string | null) => T) {
  const [fallback, setFallback] = useState<string | null>(null);
  const raw = useSyncExternalStore(
    subscribe,
    () => {
      try {
        return localStorage.getItem(key);
      } catch {
        return null;
      }
    },
    server,
  );
  function write(value: T) {
    const serialized = JSON.stringify(value);
    try {
      localStorage.setItem(key, serialized);
      setFallback(null);
      window.dispatchEvent(new Event("biblioshare:library"));
    } catch {
      setFallback(serialized);
    }
  }
  return [parse(fallback ?? raw), write, fallback !== null] as const;
}
