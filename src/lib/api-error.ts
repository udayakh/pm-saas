import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { PermissionError } from "./rbac";

export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const BadRequest    = (msg: string, code = "bad_request")    => new ApiError(400, msg, code);
export const Unauthorized  = (msg = "Not authenticated")            => new ApiError(401, msg, "unauthenticated");
export const Forbidden     = (msg = "Forbidden")                    => new ApiError(403, msg, "forbidden");
export const NotFound      = (msg = "Not found")                    => new ApiError(404, msg, "not_found");
export const Conflict      = (msg: string, code = "conflict")       => new ApiError(409, msg, code);

export function errorToResponse(err: unknown): NextResponse {
  if (err instanceof ZodError) {
    return NextResponse.json(
      { error: { message: "Validation failed", code: "validation_error", details: err.flatten() } },
      { status: 422 },
    );
  }
  if (err instanceof PermissionError) {
    return NextResponse.json({ error: { message: err.message, code: "forbidden" } }, { status: 403 });
  }
  if (err instanceof ApiError) {
    return NextResponse.json({ error: { message: err.message, code: err.code } }, { status: err.status });
  }
  console.error("Unhandled API error:", err);
  return NextResponse.json(
    { error: { message: "Internal server error", code: "internal_error" } },
    { status: 500 },
  );
}
