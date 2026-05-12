import { NextRequest, NextResponse } from "next/server";
import { withAuth } from "@/lib/api-handler";
import { prisma } from "@/lib/prisma";
import { createTaskSchema, taskListQuerySchema } from "@/lib/validation";
import { BadRequest, NotFound, Forbidden } from "@/lib/api-error";
import { assertPermission, canViewTask } from "@/lib/rbac";
import { logActivity } from "@/lib/activity";
import { notify } from "@/lib/notifications";
import { publish } from "@/lib/realtime";
import { MembershipRole, Prisma, TaskStatus, TaskPriority } from "@prisma/client";

/**
 * GET /api/tasks
 * Required: projectId OR organizationId (you can't fetch tasks globally)
 * Optional filters: status, priority, assigneeId, labelId, search
 * Sorting: position | createdAt | updatedAt | dueDate | priority
 */
export const GET = withAuth(async (req: NextRequest, { user }) => {
  const url = new URL(req.url);
  const params: Record<string, string | string[]> = {};
  url.searchParams.forEach((v, k) => {
    const existing = params[k];
    if (existing === undefined) params[k] = v;
    else if (Array.isArray(existing)) existing.push(v);
    else params[k] = [existing, v];
  });
  const q = taskListQuerySchema.parse(params);

  // Resolve org from either projectId or organizationId
  let organizationId = q.organizationId;
  if (q.projectId) {
    const project = await prisma.project.findUnique({ where: { id: q.projectId } });
    if (!project) throw NotFound("Project not found.");
    organizationId = project.organizationId;
  }
  if (!organizationId) throw BadRequest("projectId or organizationId required");

  const membership = await prisma.membership.findUnique({
    where: { userId_organizationId: { userId: user.id, organizationId } },
  });
  if (!membership) throw Forbidden("Not a member of this organization.");

  const where: Prisma.TaskWhereInput = {
    organizationId,
    deletedAt: null,
    ...(q.projectId ? { projectId: q.projectId } : {}),
    ...(q.assigneeId ? { assigneeId: q.assigneeId } : {}),
    ...(q.status
      ? { status: Array.isArray(q.status) ? { in: q.status as TaskStatus[] } : (q.status as TaskStatus) }
      : {}),
    ...(q.priority
      ? { priority: Array.isArray(q.priority) ? { in: q.priority as TaskPriority[] } : (q.priority as TaskPriority) }
      : {}),
    ...(q.labelId ? { labels: { some: { labelId: q.labelId } } } : {}),
    ...(q.search
      ? {
          OR: [
            { title: { contains: q.search, mode: "insensitive" } },
            { description: { contains: q.search, mode: "insensitive" } },
          ],
        }
      : {}),
    // GUEST: only see tasks assigned to them
    ...(membership.role === MembershipRole.GUEST ? { assigneeId: user.id } : {}),
  };

  const orderBy: Prisma.TaskOrderByWithRelationInput = q.sortBy === "priority"
    ? { priority: q.sortDir }
    : q.sortBy === "dueDate"
      ? { dueDate: q.sortDir }
      : q.sortBy === "createdAt"
        ? { createdAt: q.sortDir }
        : q.sortBy === "updatedAt"
          ? { updatedAt: q.sortDir }
          : { position: q.sortDir };

  const [items, total] = await Promise.all([
    prisma.task.findMany({
      where,
      include: {
        assignee: { select: { id: true, name: true, avatarUrl: true } },
        createdBy: { select: { id: true, name: true } },
        labels: { include: { label: true } },
        _count: { select: { comments: true, attachments: true, subtasks: true } },
      },
      orderBy,
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
    }),
    prisma.task.count({ where }),
  ]);

  return NextResponse.json({
    tasks: items.map((t) => ({ ...t, labels: t.labels.map((tl) => tl.label) })),
    page: q.page,
    pageSize: q.pageSize,
    total,
  });
});

/**
 * POST /api/tasks
 */
export const POST = withAuth(async (req, { user }) => {
  const body = createTaskSchema.parse(await req.json());

  const project = await prisma.project.findFirst({
    where: { id: body.projectId, deletedAt: null },
  });
  if (!project) throw NotFound("Project not found.");

  const membership = await prisma.membership.findUnique({
    where: { userId_organizationId: { userId: user.id, organizationId: project.organizationId } },
  });
  if (!membership) throw Forbidden("Not a member of this organization.");
  assertPermission(membership.role, "task:create");

  // Last position in destination column for sane ordering
  const lastPos = await prisma.task.findFirst({
    where: { projectId: body.projectId, status: body.status ?? "TODO", deletedAt: null },
    orderBy: { position: "desc" },
    select: { position: true },
  });

  const task = await prisma.task.create({
    data: {
      organizationId: project.organizationId,
      projectId: body.projectId,
      parentTaskId: body.parentTaskId ?? null,
      title: body.title,
      description: body.description,
      status: body.status ?? "TODO",
      priority: body.priority ?? "NONE",
      dueDate: body.dueDate ?? null,
      assigneeId: body.assigneeId ?? null,
      createdById: user.id,
      position: (lastPos?.position ?? 0) + 1,
      ...(body.labelIds?.length
        ? { labels: { create: body.labelIds.map((labelId) => ({ labelId })) } }
        : {}),
    },
    include: {
      assignee: { select: { id: true, name: true, avatarUrl: true } },
      labels: { include: { label: true } },
      _count: { select: { comments: true, attachments: true, subtasks: true } },
    },
  });

  // Creator auto-watches
  await prisma.taskWatcher.create({ data: { taskId: task.id, userId: user.id } }).catch(() => {});

  // Notify assignee
  if (task.assigneeId && task.assigneeId !== user.id) {
    await prisma.taskWatcher.create({ data: { taskId: task.id, userId: task.assigneeId } }).catch(() => {});
    await notify({
      recipientId: task.assigneeId,
      type: "TASK_ASSIGNED",
      title: `${user.name} assigned you a task`,
      body: task.title,
      link: `/projects/${task.projectId}?task=${task.id}`,
      metadata: { taskId: task.id, projectId: task.projectId },
    });
  }

  await logActivity({
    organizationId: project.organizationId,
    actorId: user.id,
    action: "TASK_CREATED",
    taskId: task.id,
    metadata: { title: task.title, status: task.status },
  });

  // Realtime: notify the project channel
  publish(`project:${task.projectId}`, { kind: "task.created", task: { ...task, labels: task.labels.map((tl) => tl.label) } });

  return NextResponse.json({ task: { ...task, labels: task.labels.map((tl) => tl.label) } }, { status: 201 });
});
