import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hashPassword } from "@/lib/password";
import { createSession } from "@/lib/auth";
import { signupSchema } from "@/lib/validation";
import { Conflict, errorToResponse } from "@/lib/api-error";
import { MembershipRole } from "@prisma/client";
import { logActivity } from "@/lib/activity";

function slugify(name: string) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)+/g, "").slice(0, 40);
}

export async function POST(req: NextRequest) {
  try {
    const body = signupSchema.parse(await req.json());

    const existing = await prisma.user.findUnique({ where: { email: body.email } });
    if (existing) throw Conflict("An account with that email already exists.", "email_taken");

    const user = await prisma.$transaction(async (tx) => {
      const u = await tx.user.create({
        data: {
          email: body.email,
          name: body.name,
          passwordHash: await hashPassword(body.password),
        },
      });

      // Auto-provision a starter org so the user isn't dropped on an empty app
      const orgName = body.organizationName?.trim() || `${body.name.split(" ")[0]}'s Workspace`;
      let slug = slugify(orgName) || `workspace-${u.id.slice(0, 6)}`;
      // Ensure slug uniqueness (cheap loop, fine for signup volume)
      while (await tx.organization.findUnique({ where: { slug } })) {
        slug = `${slug}-${Math.random().toString(36).slice(2, 6)}`;
      }
      const org = await tx.organization.create({
        data: {
          name: orgName,
          slug,
          createdById: u.id,
          memberships: { create: { userId: u.id, role: MembershipRole.OWNER } },
        },
      });

      await tx.activityEvent.create({
        data: { organizationId: org.id, actorId: u.id, action: "MEMBER_JOINED" },
      });

      return u;
    });

    const ua = req.headers.get("user-agent");
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0] ?? null;
    await createSession({ userId: user.id, userAgent: ua, ip });

    return NextResponse.json({ user: { id: user.id, email: user.email, name: user.name } }, { status: 201 });
  } catch (err) {
    return errorToResponse(err);
  }
}
