import { NextRequest, NextResponse } from "next/server";
import { withAuth } from "@/lib/api-handler";
import { prisma } from "@/lib/prisma";
import { NotFound, Forbidden } from "@/lib/api-error";
import { canViewTask } from "@/lib/rbac";

type Params = { params: Promise<{ taskId: string }> };

export const POST = withAuth<Params>(async (_req, { user, requireMembership }, { params }) => {
  const { taskId } = await params;
  const task = await prisma.task.findFirst({ where: { id: taskId, deletedAt: null } });
  if (!task) throw NotFound("Task not found.");
  const m = await requireMembership(task.organizationId);
  if (!canViewTask(m.role, task.assigneeId === user.id)) throw Forbidden();
  await prisma.taskWatcher
    .create({ data: { taskId, userId: user.id } })
    .catch(() => {});
  return NextResponse.json({ watching: true });
});

export const DELETE = withAuth<Params>(async (_req, { user }, { params }) => {
  const { taskId } = await params;
  await prisma.taskWatcher
    .delete({ where: { taskId_userId: { taskId, userId: user.id } } })
    .catch(() => {});
  return NextResponse.json({ watching: false });
});
