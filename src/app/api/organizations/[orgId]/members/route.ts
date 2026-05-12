import { NextRequest, NextResponse } from "next/server";
import { withAuth } from "@/lib/api-handler";
import { prisma } from "@/lib/prisma";
import { assertPermission } from "@/lib/rbac";
import { ApiError, BadRequest } from "@/lib/api-error";
import { updateMemberSchema } from "@/lib/validation";
import { logActivity } from "@/lib/activity";
import { MembershipRole } from "@prisma/client";

type Params = { params: Promise<{ orgId: string }> };

export const GET = withAuth<Params>(async (_req, { requireMembership }, { params }) => {
  const { orgId } = await params;
  await requireMembership(orgId);
  const members = await prisma.membership.findMany({
    where: { organizationId: orgId },
    include: { user: { select: { id: true, name: true, email: true, avatarUrl: true } } },
    orderBy: [{ role: "asc" }, { createdAt: "asc" }],
  });
  return NextResponse.json({ members });
});

/**
 * PATCH /api/organizations/[orgId]/members?userId=xxx — change role
 * DELETE /api/organizations/[orgId]/members?userId=xxx — remove member
 */
export const PATCH = withAuth<Params>(async (req, { user, requireMembership }, { params }) => {
  const { orgId } = await params;
  const targetUserId = new URL(req.url).searchParams.get("userId");
  if (!targetUserId) throw BadRequest("Missing userId");
  const m = await requireMembership(orgId);
  assertPermission(m.role, "org:change_role");

  if (targetUserId === user.id) throw BadRequest("You can't change your own role.");

  const body = updateMemberSchema.parse(await req.json());

  // Don't allow demoting the last OWNER
  if (body.role !== MembershipRole.OWNER) {
    const owners = await prisma.membership.count({ where: { organizationId: orgId, role: MembershipRole.OWNER } });
    const target = await prisma.membership.findUnique({
      where: { userId_organizationId: { userId: targetUserId, organizationId: orgId } },
    });
    if (target?.role === MembershipRole.OWNER && owners <= 1) {
      throw new ApiError(400, "Cannot demote the last owner.", "last_owner");
    }
  }

  const updated = await prisma.membership.update({
    where: { userId_organizationId: { userId: targetUserId, organizationId: orgId } },
    data: { role: body.role },
  });
  await logActivity({
    organizationId: orgId,
    actorId: user.id,
    action: "MEMBER_ROLE_CHANGED",
    metadata: { targetUserId, newRole: body.role },
  });
  return NextResponse.json({ membership: updated });
});

export const DELETE = withAuth<Params>(async (req, { user, requireMembership }, { params }) => {
  const { orgId } = await params;
  const targetUserId = new URL(req.url).searchParams.get("userId");
  if (!targetUserId) throw BadRequest("Missing userId");
  const m = await requireMembership(orgId);
  assertPermission(m.role, "org:remove_member");
  if (targetUserId === user.id) throw BadRequest("Use leave-org, not remove, to remove yourself.");

  const target = await prisma.membership.findUnique({
    where: { userId_organizationId: { userId: targetUserId, organizationId: orgId } },
  });
  if (target?.role === MembershipRole.OWNER) {
    const owners = await prisma.membership.count({ where: { organizationId: orgId, role: MembershipRole.OWNER } });
    if (owners <= 1) throw new ApiError(400, "Cannot remove the last owner.", "last_owner");
  }

  await prisma.membership.delete({
    where: { userId_organizationId: { userId: targetUserId, organizationId: orgId } },
  });
  await logActivity({
    organizationId: orgId,
    actorId: user.id,
    action: "MEMBER_REMOVED",
    metadata: { targetUserId },
  });
  return NextResponse.json({ ok: true });
});
