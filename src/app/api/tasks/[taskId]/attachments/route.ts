import { NextRequest, NextResponse } from "next/server";
import { withAuth } from "@/lib/api-handler";
import { prisma } from "@/lib/prisma";
import { NotFound, BadRequest, Forbidden } from "@/lib/api-error";
import { canActOnTask, canViewTask } from "@/lib/rbac";
import { storage } from "@/lib/storage";
import { logActivity } from "@/lib/activity";
import { publish } from "@/lib/realtime";

type Params = { params: Promise<{ taskId: string }> };

const MAX_SIZE = 25 * 1024 * 1024; // 25 MB

async function loadTaskOrFail(taskId: string) {
  const t = await prisma.task.findFirst({ where: { id: taskId, deletedAt: null } });
  if (!t) throw NotFound("Task not found.");
  return t;
}

export const GET = withAuth<Params>(async (_req, { user, requireMembership }, { params }) => {
  const { taskId } = await params;
  const task = await loadTaskOrFail(taskId);
  const m = await requireMembership(task.organizationId);
  if (!canViewTask(m.role, task.assigneeId === user.id)) throw Forbidden();
  const attachments = await prisma.attachment.findMany({
    where: { taskId, deletedAt: null },
    include: { uploader: { select: { id: true, name: true } } },
    orderBy: { createdAt: "desc" },
  });
  return NextResponse.json({ attachments });
});

export const POST = withAuth<Params>(async (req, { user, requireMembership }, { params }) => {
  const { taskId } = await params;
  const task = await loadTaskOrFail(taskId);
  const m = await requireMembership(task.organizationId);
  if (!canActOnTask(m.role, task.assigneeId === user.id, "attachment:upload")) throw Forbidden();

  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) throw BadRequest("No file provided.");
  if (file.size > MAX_SIZE) throw BadRequest("File exceeds 25MB limit.");

  const buffer = Buffer.from(await file.arrayBuffer());
  const stored = await storage().put({
    buffer,
    filename: file.name,
    contentType: file.type || "application/octet-stream",
    ownerId: task.organizationId,
  });

  const attachment = await prisma.attachment.create({
    data: {
      taskId,
      uploaderId: user.id,
      filename: file.name,
      contentType: file.type || "application/octet-stream",
      size: file.size,
      storageKey: stored.storageKey,
      url: stored.url,
    },
    include: { uploader: { select: { id: true, name: true } } },
  });

  await logActivity({
    organizationId: task.organizationId,
    actorId: user.id,
    action: "TASK_ATTACHMENT_ADDED",
    taskId,
    metadata: { attachmentId: attachment.id, filename: file.name },
  });
  publish(`task:${taskId}`, { kind: "attachment.added", attachment });

  return NextResponse.json({ attachment }, { status: 201 });
});

export const DELETE = withAuth<Params>(async (req, { user, requireMembership }, { params }) => {
  const { taskId } = await params;
  const url = new URL(req.url);
  const attachmentId = url.searchParams.get("attachmentId");
  if (!attachmentId) throw BadRequest("attachmentId is required");
  const task = await loadTaskOrFail(taskId);
  const m = await requireMembership(task.organizationId);
  if (!canActOnTask(m.role, task.assigneeId === user.id, "attachment:delete")) throw Forbidden();

  const att = await prisma.attachment.findFirst({ where: { id: attachmentId, taskId, deletedAt: null } });
  if (!att) throw NotFound("Attachment not found.");
  await storage().delete(att.storageKey).catch(() => {});
  await prisma.attachment.update({ where: { id: attachmentId }, data: { deletedAt: new Date() } });

  await logActivity({
    organizationId: task.organizationId,
    actorId: user.id,
    action: "TASK_ATTACHMENT_REMOVED",
    taskId,
    metadata: { attachmentId, filename: att.filename },
  });
  publish(`task:${taskId}`, { kind: "attachment.removed", attachmentId });

  return NextResponse.json({ ok: true });
});

// Multipart bodies — let Next.js auto-handle bodyParser
export const runtime = "nodejs";
