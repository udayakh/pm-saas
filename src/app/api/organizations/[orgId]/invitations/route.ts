import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { withAuth } from "@/lib/api-handler";
import { prisma } from "@/lib/prisma";
import { inviteMemberSchema } from "@/lib/validation";
import { ApiError, BadRequest, Conflict } from "@/lib/api-error";
import { assertPermission } from "@/lib/rbac";
import { send } from "@/lib/email";
import { logActivity } from "@/lib/activity";

const sha256 = (s: string) => crypto.createHash("sha256").update(s).digest("hex");
type Params = { params: Promise<{ orgId: string }> };

export const GET = withAuth<Params>(async (_req, { requireMembership }, { params }) => {
  const { orgId } = await params;
  await requireMembership(orgId);
  const invitations = await prisma.invitation.findMany({
    where: { organizationId: orgId },
    include: { invitedBy: { select: { id: true, name: true } } },
    orderBy: { createdAt: "desc" },
  });
  return NextResponse.json({ invitations });
});

export const POST = withAuth<Params>(async (req, { user, requireMembership }, { params }) => {
  const { orgId } = await params;
  const m = await requireMembership(orgId);
  assertPermission(m.role, "org:invite_member");
  const body = inviteMemberSchema.parse(await req.json());

  // Reject if user already a member
  const existingUser = await prisma.user.findUnique({ where: { email: body.email } });
  if (existingUser) {
    const existingMember = await prisma.membership.findUnique({
      where: { userId_organizationId: { userId: existingUser.id, organizationId: orgId } },
    });
    if (existingMember) throw Conflict("That user is already a member of this org.", "already_member");
  }

  // Upsert pending invitation
  const token = crypto.randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 24 * 7); // 7 days
  const invitation = await prisma.invitation.upsert({
    where: { organizationId_email: { organizationId: orgId, email: body.email } },
    create: {
      organizationId: orgId,
      email: body.email,
      role: body.role,
      tokenHash: sha256(token),
      invitedById: user.id,
      expiresAt,
      status: "PENDING",
    },
    update: {
      role: body.role,
      tokenHash: sha256(token),
      expiresAt,
      status: "PENDING",
      invitedById: user.id,
      acceptedAt: null,
    },
  });

  const org = await prisma.organization.findUnique({ where: { id: orgId } });
  const acceptUrl = `${process.env.APP_URL || "http://localhost:3000"}/accept-invite?token=${token}`;
  await send({
    to: body.email,
    subject: `You're invited to ${org?.name ?? "an organization"}`,
    text: `${user.name} invited you to join ${org?.name}.\nAccept: ${acceptUrl}\nExpires in 7 days.`,
  });

  await logActivity({
    organizationId: orgId,
    actorId: user.id,
    action: "MEMBER_INVITED",
    metadata: { email: body.email, role: body.role },
  });

  return NextResponse.json({ invitation }, { status: 201 });
});

export const DELETE = withAuth<Params>(async (req, { requireMembership }, { params }) => {
  const { orgId } = await params;
  const invId = new URL(req.url).searchParams.get("invitationId");
  if (!invId) throw BadRequest("Missing invitationId");
  const m = await requireMembership(orgId);
  assertPermission(m.role, "org:invite_member");
  await prisma.invitation.update({
    where: { id: invId },
    data: { status: "REVOKED" },
  });
  return NextResponse.json({ ok: true });
});
