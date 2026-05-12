/**
 * In-process pub/sub.
 *
 * This implementation uses Node's EventEmitter — perfect for a single-node
 * dev environment and small deployments. The public API (`publish`,
 * `subscribe`) is shaped to match Redis/Ably/Pusher so you can swap the
 * underlying transport later without changing call sites.
 *
 * For a horizontally-scaled deployment, replace the EventEmitter with:
 *   - Redis Pub/Sub (`redis.publish/subscribe`)
 *   - Postgres LISTEN/NOTIFY
 *   - Ably, Pusher, Soketi, etc.
 */
import { EventEmitter } from "node:events";

// Use a global to survive Next.js hot reload in dev.
const globalForBus = globalThis as unknown as { __pmBus?: EventEmitter };
const bus = globalForBus.__pmBus ?? new EventEmitter();
bus.setMaxListeners(1000);
if (process.env.NODE_ENV !== "production") globalForBus.__pmBus = bus;

export interface RealtimeMessage {
  kind: string;
  [key: string]: unknown;
}

export function publish(channel: string, message: RealtimeMessage) {
  bus.emit(channel, message);
}

export function subscribe(channel: string, handler: (msg: RealtimeMessage) => void): () => void {
  bus.on(channel, handler);
  return () => bus.off(channel, handler);
}

/**
 * Wrap a channel as a Server-Sent Events ReadableStream.
 * Used by /api/realtime/[channel]/route.ts.
 */
export function sseStreamFor(channel: string): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  let unsubscribe: (() => void) | null = null;
  let heartbeat: ReturnType<typeof setInterval> | null = null;

  return new ReadableStream({
    start(controller) {
      const send = (data: unknown, event?: string) => {
        try {
          if (event) controller.enqueue(encoder.encode(`event: ${event}\n`));
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
        } catch {
          // controller closed
        }
      };
      send({ kind: "ready", channel }, "ready");
      unsubscribe = subscribe(channel, (msg) => send(msg, msg.kind));
      // Heartbeat keeps the connection alive through proxies/load balancers
      heartbeat = setInterval(() => {
        try { controller.enqueue(encoder.encode(`: ping\n\n`)); } catch { /* closed */ }
      }, 25_000);
    },
    cancel() {
      unsubscribe?.();
      if (heartbeat) clearInterval(heartbeat);
    },
  });
}
