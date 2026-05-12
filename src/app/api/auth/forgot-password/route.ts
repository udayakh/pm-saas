import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import { forgotPasswordSchema, resetPasswordSchema } from "@/lib/validation";
import { hashPassword } from "@/lib/password";
import { send } from "@/lib/email";
import { errorToResponse, ApiError } from "@/lib/api-error";

const sha256 = (s: string) => crypto.createHash("sha256").update(s).digest("hex");

/** Request a password reset email. Always returns 200 to prevent user enumeration. */
export async function POST(req: NextRequest) {
  try {
    const { email } = forgotPasswordSchema.parse(await req.json());
    const user = await prisma.user.findUnique({ where: { email } });
    if (user) {
      const token = crypto.randomBytes(32).toString("base64url");
      const expiresAt = new Date(Date.now() + 1000 * 60 * 60); // 1 hour
      await prisma.passwordResetToken.create({
        data: { userId: user.id, tokenHash: sha256(token), expiresAt },
      });
      const url = `${process.env.APP_URL || "http://localhost:3000"}/reset-password?token=${token}`;
      await send({
        to: user.email,
        subject: "Reset your password",
        text: `Click here to reset your password: ${url}\nThis link expires in 1 hour.`,
      });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    return errorToResponse(err);
  }
}

/** Apply a new password using a token from the email link. */
export async function PATCH(req: NextRequest) {
  try {
    const { token, password } = resetPasswordSchema.parse(await req.json());
    const record = await prisma.passwordResetToken.findUnique({ where: { tokenHash: sha256(token) } });
    if (!record || record.usedAt || record.expiresAt < new Date()) {
      throw new ApiError(400, "Invalid or expired token.", "invalid_token");
    }
    await prisma.$transaction([
      prisma.user.update({ where: { id: record.userId }, data: { passwordHash: await hashPassword(password) } }),
      prisma.passwordResetToken.update({ where: { id: record.id }, data: { usedAt: new Date() } }),
      // Revoke all existing sessions on password change
      prisma.session.updateMany({ where: { userId: record.userId, revokedAt: null }, data: { revokedAt: new Date() } }),
    ]);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return errorToResponse(err);
  }
}
