import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { verifyPassword } from "@/lib/password";
import { createSession } from "@/lib/auth";
import { loginSchema } from "@/lib/validation";
import { ApiError, errorToResponse } from "@/lib/api-error";

export async function POST(req: NextRequest) {
  try {
    const body = loginSchema.parse(await req.json());
    const user = await prisma.user.findUnique({ where: { email: body.email } });
    // Constant-time-ish: always run a bcrypt compare even if the user is missing
    const ok = user
      ? await verifyPassword(body.password, user.passwordHash)
      : await verifyPassword(body.password, "$2a$12$0000000000000000000000.invalidhashforuserenum0000000000");
    if (!user || !ok || user.deletedAt) {
      throw new ApiError(401, "Invalid email or password.", "invalid_credentials");
    }

    const ua = req.headers.get("user-agent");
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0] ?? null;
    await createSession({ userId: user.id, userAgent: ua, ip });

    return NextResponse.json({ user: { id: user.id, email: user.email, name: user.name } });
  } catch (err) {
    return errorToResponse(err);
  }
}
