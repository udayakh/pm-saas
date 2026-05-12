import { NextRequest, NextResponse } from "next/server";
import { withAuth } from "@/lib/api-handler";
import { prisma } from "@/lib/prisma";
import { createOrgSchema } from "@/lib/validation";
import { Conflict } from "@/lib/api-error";
import { MembershipRole } from "@prisma/client";

function slugify(name: string) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)+/g, "").slice(0, 40);
}

export const GET = withAuth(async (_req: NextRequest, { user }) => {
  const memberships = await prisma.membership.findMany({
    where: { userId: user.id, organization: { deletedAt: null } },
    include: { organization: true },
    orderBy: { createdAt: "asc" },
  });
  return NextResponse.json({ organizations: memberships.map((m) => ({ ...m.organization, role: m.role })) });
});

export const POST = withAuth(async (req: NextRequest, { user }) => {
  const body = createOrgSchema.parse(await req.json());
  let slug = body.slug || slugify(body.name);
  if (!slug) slug = `workspace-${user.id.slice(0, 6)}`;
  if (await prisma.organization.findUnique({ where: { slug } })) {
    throw Conflict("That slug is taken.", "slug_taken");
  }
  const org = await prisma.organization.create({
    data: {
      name: body.name,
      slug,
      createdById: user.id,
      memberships: { create: { userId: user.id, role: MembershipRole.OWNER } },
    },
  });
  return NextResponse.json({ organization: org }, { status: 201 });
});
