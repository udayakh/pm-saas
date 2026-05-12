import { NextRequest, NextResponse } from "next/server";
import { withAuth, parsePagination } from "@/lib/api-handler";
import { prisma } from "@/lib/prisma";
import { createCommentSchema } from "@/lib/validation";
import { NotFound, Forbidden } from "@/lib/api-error";
import { canActOnTask, canViewTask } from "@/lib/rbac";
import { logActivity } from "@/lib/activity";
import { notify, extractMentionIds } from "@/lib/notifications";
import { publish } from "@/lib/realtime";

type Params = { params: Promise<{ taskId: string }> };

async function loadTaskOrFail(taskId: string) {
  const t = await prisma.task.findFirst({ where: { id: taskId, deletedAt: null } });
  if (!t) throw NotFound("Task not found.");
  return t;
}

export const GET = withAuth<Params>(async (req, { user, requireMembership }, { params }) => {
  const { taskId } = await params;
  const task = await loadTaskOrFail(taskId);
  const m = await requireMembership(task.organizationId);
  if (!canViewTask(m.role, task.assigneeId === user.id)) throw Forbidden();

  const { skip, take, page, pageSize } = parsePagination(req, { page: 1, pageSize: 50 });
  const [comments, total] = await Promise.all([
    prisma.comment.findMany({
      where: { taskId, deletedAt: null },
      include: { author: { select: { id: true, name: true, avatarUrl: true } } },
      orderBy: { createdAt: "asc" },
      skip, take,
    }),
    prisma.comment.count({ where: { taskId, deletedAt: null } }),
  ]);
  return NextResponse.json({ comments, page, pageSize, total });
});

export const POST = withAuth<Params>(async (req, { user, requireMembership }, { params }) => {
  const { taskId } = await params;
  const task = await loadTaskOrFail(taskId);
  const m = await requireMembership(task.organizationId);
  const isAssignee = task.assigneeId === user.id;
  if (!canActOnTask(m.role, isAssignee, "task:comment")) throw Forbidden();

  const body = createCommentSchema.parse(await req.json());
  const comment = await prisma.comment.create({
    data: { taskId, authorId: user.id, body: body.body },
    include: { author: { select: { id: true, name: true, avatarUrl: true } } },
  });

  // Commenter auto-watches
  await prisma.taskWatcher.create({ data: { taskId, userId: user.id } }).catch(() => {});

  // Notify watchers (excluding the actor)
  const watchers = await prisma.taskWatcher.findMany({ where: { taskId, userId: { not: user.id } } });
  for (const w of watchers) {
    await notify({
      recipientId: w.userId,
      type: "TASK_COMMENTED",
      title: `${user.name} commented on a task you're watching`,
      body: body.body.slice(0, 140),
      link: `/projects/${task.projectId}?task=${task.id}`,
      metadata: { taskId, commentId: comment.id },
    });
  }

  // Mentions → extra notifications
  const mentions = extractMentionIds(body.body);
  for (const uid of mentions) {
    if (uid === user.id) continue;
    await notify({
      recipientId: uid,
      type: "TASK_MENTIONED",
      title: `${user.name} mentioned you`,
      body: body.body.slice(0, 140),
      link: `/projects/${task.projectId}?task=${task.id}`,
      metadata: { taskId, commentId: comment.id },
    });
  }

  await logActivity({
    organizationId: task.organizationId,
    actorId: user.id,
    action: "TASK_COMMENTED",
    taskId,
    metadata: { commentId: comment.id },
  });

  publish(`task:${taskId}`, { kind: "comment.created", comment });
  publish(`project:${task.projectId}`, { kind: "task.activity", taskId });

  return NextResponse.json({ comment }, { status: 201 });
});
