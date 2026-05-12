import { NextRequest, NextResponse } from "next/server";
import { withAuth, parsePagination } from "@/lib/api-handler";
import { prisma } from "@/lib/prisma";
import { createProjectSchema } from "@/lib/validation";
import { assertPermission } from "@/lib/rbac";
import { BadRequest } from "@/lib/api-error";
import { logActivity } from "@/lib/activity";

export const GET = withAuth(async (req: NextRequest, { user }) => {
  const url = new URL(req.url);
  const organizationId = url.searchParams.get("organizationId");
  if (!organizationId) throw BadRequest("organizationId is required");

  // RBAC: must be a member
  const membership = await prisma.membership.findUnique({
    where: { userId_organizationId: { userId: user.id, organizationId } },
  });
  if (!membership) throw BadRequest("Not a member of this organization.");

  const { skip, take, page, pageSize } = parsePagination(req);
  const status = url.searchParams.get("status") || undefined;
  const search = url.searchParams.get("search")?.trim() || undefined;

  const where = {
    organizationId,
    deletedAt: null,
    ...(status ? { status: status as any } : {}),
    ...(search ? { name: { contains: search, mode: "insensitive" as const } } : {}),
  };
  const [items, total] = await Promise.all([
    prisma.project.findMany({
      where,
      include: { _count: { select: { tasks: true } } },
      orderBy: { createdAt: "desc" },
      skip, take,
    }),
    prisma.project.count({ where }),
  ]);

  return NextResponse.json({ projects: items, page, pageSize, total });
});

export const POST = withAuth(async (req: NextRequest, { user, requireMembership }) => {
  const body = createProjectSchema.parse(await req.json());
  const m = await requireMembership(body.organizationId);
  assertPermission(m.role, "project:create");
  const project = await prisma.project.create({
    data: {
      organizationId: body.organizationId,
      name: body.name,
      description: body.description,
      status: body.status,
      color: body.color,
      createdById: user.id,
    },
  });
  await logActivity({
    organizationId: body.organizationId,
    actorId: user.id,
    action: "PROJECT_CREATED",
    metadata: { projectId: project.id, name: project.name },
  });
  return NextResponse.json({ project }, { status: 201 });
});
