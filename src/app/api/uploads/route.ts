import { NextRequest, NextResponse } from "next/server";
import { withAuth } from "@/lib/api-handler";
import { BadRequest } from "@/lib/api-error";
import { storage } from "@/lib/storage";

const MAX_SIZE = 5 * 1024 * 1024;

export const POST = withAuth(async (req: NextRequest, { user }) => {
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) throw BadRequest("No file provided.");
  if (file.size > MAX_SIZE) throw BadRequest("File exceeds 5MB limit.");
  const buf = Buffer.from(await file.arrayBuffer());
  const stored = await storage().put({
    buffer: buf,
    filename: file.name,
    contentType: file.type || "application/octet-stream",
    ownerId: user.id,
  });
  return NextResponse.json({ storageKey: stored.storageKey, url: stored.url, filename: file.name, size: file.size, contentType: file.type });
});

export const runtime = "nodejs";
