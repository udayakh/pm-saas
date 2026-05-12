import { NextRequest, NextResponse } from "next/server";
import { withAuth, parsePagination } from "@/lib/api-handler";
import { prisma } from "@/lib/prisma";

export const GET = withAuth(async (req: NextRequest, { user }) => {
  const { skip, take, page, pageSize } = parsePagination(req, { page: 1, pageSize: 50 });
  const filter = new URL(req.url).searchParams.get("filter"); // "unread" | undefined
  const where = { recipientId: user.id, ...(filter === "unread" ? { readAt: null } : {}) };
  const [items, total, unread] = await Promise.all([
    prisma.notification.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip, take,
    }),
    prisma.notification.count({ where }),
    prisma.notification.count({ where: { recipientId: user.id, readAt: null } }),
  ]);
  return NextResponse.json({ notifications: items, page, pageSize, total, unread });
});

/** PATCH with body: { id?: string, all?: boolean } */
export const PATCH = withAuth(async (req, { user }) => {
  const body = (await req.json().catch(() => ({}))) as { id?: string; all?: boolean };
  if (body.all) {
    await prisma.notification.updateMany({
      where: { recipientId: user.id, readAt: null },
      data: { readAt: new Date() },
    });
  } else if (body.id) {
    await prisma.notification.updateMany({
      where: { id: body.id, recipientId: user.id },
      data: { readAt: new Date() },
    });
  }
  return NextResponse.json({ ok: true });
});
