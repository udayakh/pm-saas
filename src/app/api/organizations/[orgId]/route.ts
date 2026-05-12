import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withAuth } from "@/lib/api-handler";
import { NotFound } from "@/lib/api-error";
import { assertPermission } from "@/lib/rbac";
import { z } from "zod";

type Params = { params: Promise<{ orgId: string }> };

export const GET = withAuth<Params>(async (_req, { user, requireMembership }, { params }) => {
  const { orgId } = await params;
  const membership = await requireMembership(orgId);
  const org = await prisma.organization.findFirst({ where: { id: orgId, deletedAt: null } });
  if (!org) throw NotFound();
  return NextResponse.json({ organization: org, role: membership.role });
});

const updateSchema = z.object({ name: z.string().min(1).max(80).optional() });

export const PATCH = withAuth<Params>(async (req, { requireMembership }, { params }) => {
  const { orgId } = await params;
  const m = await requireMembership(orgId);
  assertPermission(m.role, "org:update");
  const body = updateSchema.parse(await req.json());
  const org = await prisma.organization.update({ where: { id: orgId }, data: body });
  return NextResponse.json({ organization: org });
});

export const DELETE = withAuth<Params>(async (_req, { requireMembership }, { params }) => {
  const { orgId } = await params;
  const m = await requireMembership(orgId);
  assertPermission(m.role, "org:delete");
  await prisma.organization.update({ where: { id: orgId }, data: { deletedAt: new Date() } });
  return NextResponse.json({ ok: true });
});
