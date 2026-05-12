"use client";
import { useEffect, useRef } from "react";

type Handler = (msg: any) => void;

/**
 * Subscribe to a server channel (project:abc, task:xyz, user:def).
 * The handler receives each message; the message shape is { kind: string, ...rest }.
 * Automatically reconnects on transient errors with exponential backoff.
 */
export function useRealtime(channel: string | null | undefined, handler: Handler) {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  useEffect(() => {
    if (!channel) return;
    let es: EventSource | null = null;
    let cancelled = false;
    let attempt = 0;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      if (cancelled) return;
      es = new EventSource(`/api/realtime/${encodeURIComponent(channel)}`);
      const dispatch = (e: MessageEvent) => {
        try { handlerRef.current(JSON.parse(e.data)); } catch { /* ignore malformed */ }
      };
      es.onmessage = dispatch;
      // Listen for named events too
      ["ready", "task.created", "task.updated", "task.deleted", "comment.created",
       "attachment.added", "attachment.removed", "notification", "task.activity", "typing"]
        .forEach((name) => es?.addEventListener(name, dispatch as EventListener));
      es.onopen = () => { attempt = 0; };
      es.onerror = () => {
        es?.close();
        if (cancelled) return;
        attempt = Math.min(attempt + 1, 6);
        const delay = Math.min(1000 * 2 ** attempt, 30_000);
        reconnectTimer = setTimeout(connect, delay);
      };
    };
    connect();

    return () => {
      cancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      es?.close();
    };
  }, [channel]);
}
