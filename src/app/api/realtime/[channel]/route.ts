/**
 * Server-Sent Events endpoint. The client opens an EventSource at
 *   /api/realtime/project:abc
 *   /api/realtime/task:xyz
 *   /api/realtime/user:def  (private — for notifications)
 *
 * We authorize the user, then return an SSE stream that pipes any
 * realtime events published to that channel from server-side mutations.
 */
import { NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { sseStreamFor } from "@/lib/realtime";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Params = { params: Promise<{ channel: string }> };

export async function GET(_req: NextRequest, { params }: Params) {
  const { channel } = await params;
  const user = await getCurrentUser();
  if (!user) return new Response("unauthorized", { status: 401 });

  // Authorize per-channel
  const [kind, id] = channel.split(":");
  if (!kind || !id) return new Response("bad channel", { status: 400 });

  if (kind === "user") {
    if (id !== user.id) return new Response("forbidden", { status: 403 });
  } else if (kind === "project") {
    const project = await prisma.project.findUnique({ where: { id } });
    if (!project) return new Response("not found", { status: 404 });
    const m = await prisma.membership.findUnique({
      where: { userId_organizationId: { userId: user.id, organizationId: project.organizationId } },
    });
    if (!m) return new Response("forbidden", { status: 403 });
  } else if (kind === "task") {
    const task = await prisma.task.findUnique({ where: { id } });
    if (!task) return new Response("not found", { status: 404 });
    const m = await prisma.membership.findUnique({
      where: { userId_organizationId: { userId: user.id, organizationId: task.organizationId } },
    });
    if (!m) return new Response("forbidden", { status: 403 });
  } else {
    return new Response("unknown channel kind", { status: 400 });
  }

  const stream = sseStreamFor(channel);
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
