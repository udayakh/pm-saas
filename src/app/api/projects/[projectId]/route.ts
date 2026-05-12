import { NextRequest, NextResponse } from "next/server";
import { withAuth } from "@/lib/api-handler";
import { prisma } from "@/lib/prisma";
import { updateProjectSchema } from "@/lib/validation";
import { NotFound } from "@/lib/api-error";
import { assertPermission } from "@/lib/rbac";
import { logActivity } from "@/lib/activity";

type Params = { params: Promise<{ projectId: string }> };

async function loadProjectOrFail(projectId: string) {
  const project = await prisma.project.findFirst({
    where: { id: projectId, deletedAt: null },
    include: { _count: { select: { tasks: true } } },
  });
  if (!project) throw NotFound("Project not found.");
  return project;
}

export const GET = withAuth<Params>(async (_req, { requireMembership }, { params }) => {
  const { projectId } = await params;
  const project = await loadProjectOrFail(projectId);
  await requireMembership(project.organizationId);
  return NextResponse.json({ project });
});

export const PATCH = withAuth<Params>(async (req, { user, requireMembership }, { params }) => {
  const { projectId } = await params;
  const project = await loadProjectOrFail(projectId);
  const m = await requireMembership(project.organizationId);
  assertPermission(m.role, "project:update");
  const body = updateProjectSchema.parse(await req.json());
  const updated = await prisma.project.update({
    where: { id: projectId },
    data: body,
  });
  await logActivity({
    organizationId: project.organizationId,
    actorId: user.id,
    action: "PROJECT_UPDATED",
    metadata: { projectId, changes: body },
  });
  return NextResponse.json({ project: updated });
});

export const DELETE = withAuth<Params>(async (_req, { user, requireMembership }, { params }) => {
  const { projectId } = await params;
  const project = await loadProjectOrFail(projectId);
  const m = await requireMembership(project.organizationId);
  assertPermission(m.role, "project:delete");
  await prisma.project.update({ where: { id: projectId }, data: { deletedAt: new Date() } });
  await logActivity({
    organizationId: project.organizationId,
    actorId: user.id,
    action: "PROJECT_DELETED",
    metadata: { projectId, name: project.name },
  });
  return NextResponse.json({ ok: true });
});
