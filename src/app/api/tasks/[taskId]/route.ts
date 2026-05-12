import { NextRequest, NextResponse } from "next/server";
import { withAuth } from "@/lib/api-handler";
import { prisma } from "@/lib/prisma";
import { updateTaskSchema } from "@/lib/validation";
import { NotFound, Forbidden } from "@/lib/api-error";
import { canActOnTask, canViewTask, assertPermission } from "@/lib/rbac";
import { logActivity } from "@/lib/activity";
import { notify } from "@/lib/notifications";
import { publish } from "@/lib/realtime";
import { ActivityAction } from "@prisma/client";

type Params = { params: Promise<{ taskId: string }> };

async function loadTaskOrFail(taskId: string) {
  const task = await prisma.task.findFirst({
    where: { id: taskId, deletedAt: null },
    include: {
      assignee: { select: { id: true, name: true, avatarUrl: true } },
      createdBy: { select: { id: true, name: true } },
      labels: { include: { label: true } },
      watchers: { select: { userId: true } },
      _count: { select: { comments: true, attachments: true, subtasks: true } },
    },
  });
  if (!task) throw NotFound("Task not found.");
  return task;
}

export const GET = withAuth<Params>(async (_req, { user, requireMembership }, { params }) => {
  const { taskId } = await params;
  const task = await loadTaskOrFail(taskId);
  const membership = await requireMembership(task.organizationId);
  const isAssignee = task.assigneeId === user.id;
  if (!canViewTask(membership.role, isAssignee)) throw Forbidden("You don't have access to this task.");

  return NextResponse.json({
    task: { ...task, labels: task.labels.map((tl) => tl.label) },
  });
});

export const PATCH = withAuth<Params>(async (req, { user, requireMembership }, { params }) => {
  const { taskId } = await params;
  const task = await loadTaskOrFail(taskId);
  const membership = await requireMembership(task.organizationId);
  const isAssignee = task.assigneeId === user.id;
  if (!canActOnTask(membership.role, isAssignee, "task:update")) throw Forbidden();

  const body = updateTaskSchema.parse(await req.json());

  // Apply label changes via a small diff if provided
  const { labelIds, ...rest } = body;

  const updated = await prisma.$transaction(async (tx) => {
    const u = await tx.task.update({
      where: { id: taskId },
      data: rest as any,
    });

    if (labelIds) {
      await tx.taskLabel.deleteMany({ where: { taskId } });
      if (labelIds.length) {
        await tx.taskLabel.createMany({
          data: labelIds.map((labelId) => ({ taskId, labelId })),
          skipDuplicates: true,
        });
      }
    }

    return tx.task.findUniqueOrThrow({
      where: { id: taskId },
      include: {
        assignee: { select: { id: true, name: true, avatarUrl: true } },
        labels: { include: { label: true } },
        _count: { select: { comments: true, attachments: true, subtasks: true } },
      },
    });
  });

  // Detect status / assignee changes for richer audit + notifications
  const changes: Record<string, { from: unknown; to: unknown }> = {};
  if (rest.status !== undefined && rest.status !== task.status) changes.status = { from: task.status, to: rest.status };
  if (rest.priority !== undefined && rest.priority !== task.priority) changes.priority = { from: task.priority, to: rest.priority };
  if (rest.assigneeId !== undefined && rest.assigneeId !== task.assigneeId) changes.assigneeId = { from: task.assigneeId, to: rest.assigneeId };
  if (rest.dueDate !== undefined) changes.dueDate = { from: task.dueDate, to: rest.dueDate };
  if (rest.title !== undefined && rest.title !== task.title) changes.title = { from: task.title, to: rest.title };

  // Audit log entries
  await logActivity({
    organizationId: task.organizationId,
    actorId: user.id,
    action: "TASK_UPDATED",
    taskId: task.id,
    metadata: { changes },
  });
  if (changes.status) {
    await logActivity({
      organizationId: task.organizationId,
      actorId: user.id,
      action: "TASK_STATUS_CHANGED",
      taskId: task.id,
      metadata: { from: changes.status.from, to: changes.status.to },
    });
  }
  if (changes.assigneeId) {
    await logActivity({
      organizationId: task.organizationId,
      actorId: user.id,
      action: "TASK_ASSIGNED",
      taskId: task.id,
      metadata: { from: changes.assigneeId.from, to: changes.assigneeId.to },
    });
    // Notify new assignee
    if (changes.assigneeId.to && changes.assigneeId.to !== user.id) {
      await prisma.taskWatcher
        .create({ data: { taskId: task.id, userId: changes.assigneeId.to as string } })
        .catch(() => {});
      await notify({
        recipientId: changes.assigneeId.to as string,
        type: "TASK_ASSIGNED",
        title: `${user.name} assigned you a task`,
        body: updated.title,
        link: `/projects/${task.projectId}?task=${task.id}`,
        metadata: { taskId: task.id, projectId: task.projectId },
      });
    }
  }

  // Notify all watchers (excluding actor) about updates
  const watchers = await prisma.taskWatcher.findMany({
    where: { taskId: task.id, userId: { not: user.id } },
  });
  for (const w of watchers) {
    // Use status-changed type when applicable
    if (changes.status) {
      await notify({
        recipientId: w.userId,
        type: "TASK_STATUS_CHANGED",
        title: `Status changed: ${updated.title}`,
        body: `${changes.status.from} → ${changes.status.to}`,
        link: `/projects/${task.projectId}?task=${task.id}`,
        metadata: { taskId: task.id },
      });
    }
  }

  // Realtime
  publish(`project:${task.projectId}`, {
    kind: "task.updated",
    task: { ...updated, labels: updated.labels.map((tl) => tl.label) },
  });
  publish(`task:${task.id}`, {
    kind: "task.updated",
    task: { ...updated, labels: updated.labels.map((tl) => tl.label) },
  });

  return NextResponse.json({ task: { ...updated, labels: updated.labels.map((tl) => tl.label) } });
});

export const DELETE = withAuth<Params>(async (_req, { user, requireMembership }, { params }) => {
  const { taskId } = await params;
  const task = await loadTaskOrFail(taskId);
  const membership = await requireMembership(task.organizationId);
  assertPermission(membership.role, "task:delete");

  await prisma.task.update({ where: { id: taskId }, data: { deletedAt: new Date() } });
  await logActivity({
    organizationId: task.organizationId,
    actorId: user.id,
    action: "TASK_DELETED",
    taskId: task.id,
    metadata: { title: task.title },
  });
  publish(`project:${task.projectId}`, { kind: "task.deleted", taskId: task.id });

  return NextResponse.json({ ok: true });
});
