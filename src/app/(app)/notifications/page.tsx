"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Check, CheckCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useRealtime } from "@/hooks/use-realtime";
import { useAuth } from "@/hooks/use-auth";
import { formatRelative } from "@/lib/utils";

interface Notification {
  id: string;
  type: string;
  title: string;
  body: string | null;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

export default function NotificationsPage() {
  const { user } = useAuth();
  const [items, setItems] = useState<Notification[]>([]);
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try {
      const url = filter === "unread" ? "/api/notifications?filter=unread" : "/api/notifications";
      const data = await fetch(url).then((r) => r.json());
      setItems(data.notifications ?? []);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [filter]);

  useRealtime(user ? `user:${user.id}` : null, (msg) => {
    if (msg.kind === "notification") {
      setItems((prev) => [msg.notification, ...prev]);
    }
  });

  async function markRead(id: string) {
    await fetch("/api/notifications", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ id }) });
    setItems((prev) => prev.map((n) => (n.id === id ? { ...n, readAt: new Date().toISOString() } : n)));
  }

  async function markAllRead() {
    await fetch("/api/notifications", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ all: true }) });
    setItems((prev) => prev.map((n) => (n.readAt ? n : { ...n, readAt: new Date().toISOString() })));
  }

  return (
    <div className="p-6 max-w-3xl">
      <header className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Notifications</h1>
        <Button variant="ghost" size="sm" onClick={markAllRead}><CheckCheck className="size-4" /> Mark all read</Button>
      </header>

      <div className="mb-4 flex gap-2">
        <Button size="sm" variant={filter === "all" ? "primary" : "secondary"} onClick={() => setFilter("all")}>All</Button>
        <Button size="sm" variant={filter === "unread" ? "primary" : "secondary"} onClick={() => setFilter("unread")}>Unread</Button>
      </div>

      <div className="rounded-lg border border-border bg-surface divide-y divide-border">
        {loading && <div className="p-4 text-sm text-muted">Loading…</div>}
        {!loading && items.length === 0 && <div className="p-6 text-center text-sm text-muted">No notifications.</div>}
        {items.map((n) => (
          <div key={n.id} className={`flex items-start gap-3 p-4 ${n.readAt ? "" : "bg-bg/30"}`}>
            <div className="size-2 mt-2 rounded-full" style={{ background: n.readAt ? "transparent" : "rgb(var(--brand))" }} />
            <div className="min-w-0 flex-1">
              <div className="text-sm">
                {n.link ? <Link href={n.link} className="font-medium hover:underline">{n.title}</Link> : <span className="font-medium">{n.title}</span>}
              </div>
              {n.body && <div className="text-sm text-muted mt-0.5">{n.body}</div>}
              <div className="text-[11px] text-muted mt-1">{formatRelative(n.createdAt)} · {n.type.toLowerCase().replace(/_/g, " ")}</div>
            </div>
            {!n.readAt && (
              <button onClick={() => markRead(n.id)} className="rounded p-1 text-muted hover:bg-bg hover:text-fg" title="Mark read">
                <Check className="size-4" />
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
