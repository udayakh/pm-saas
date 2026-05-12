import { NextRequest, NextResponse } from "next/server";
import { Membership, MembershipRole, User } from "@prisma/client";
import { getCurrentUser } from "./auth";
import { ApiError, Forbidden, NotFound, Unauthorized, errorToResponse } from "./api-error";
import { prisma } from "./prisma";

export interface AuthedCtx {
  user: User;
  /** Fetches the membership for an org, throws 403 if the user isn't a member. */
  requireMembership: (organizationId: string) => Promise<Membership>;
  /** Asserts the active user has any of the given roles in the org. */
  requireRole: (organizationId: string, roles: MembershipRole[]) => Promise<Membership>;
}

type Handler<P> = (req: NextRequest, ctx: AuthedCtx, params: P) => Promise<NextResponse | Response>;

/**
 * Wrap a route handler with auth + uniform error handling.
 *
 * Usage:
 *   export const GET = withAuth(async (req, { user, requireMembership }, { params }) => { ... });
 */
export function withAuth<P = unknown>(handler: Handler<P>) {
  return async (req: NextRequest, paramsObj: P): Promise<Response> => {
    try {
      const user = await getCurrentUser();
      if (!user) throw Unauthorized();

      const ctx: AuthedCtx = {
        user,
        requireMembership: async (organizationId) => {
          const m = await prisma.membership.findUnique({
            where: { userId_organizationId: { userId: user.id, organizationId } },
          });
          if (!m) throw Forbidden("You are not a member of this organization.");
          return m;
        },
        requireRole: async (organizationId, roles) => {
          const m = await prisma.membership.findUnique({
            where: { userId_organizationId: { userId: user.id, organizationId } },
          });
          if (!m) throw Forbidden("You are not a member of this organization.");
          if (!roles.includes(m.role)) throw Forbidden();
          return m;
        },
      };

      return await handler(req, ctx, paramsObj);
    } catch (err) {
      return errorToResponse(err);
    }
  };
}

/** Same as withAuth, but the handler is optional-auth (works for public endpoints with conditional user). */
export function withMaybeAuth<P = unknown>(
  handler: (req: NextRequest, user: User | null, params: P) => Promise<NextResponse | Response>
) {
  return async (req: NextRequest, paramsObj: P): Promise<Response> => {
    try {
      const user = await getCurrentUser();
      return await handler(req, user, paramsObj);
    } catch (err) {
      return errorToResponse(err);
    }
  };
}

/** Helper to parse pagination from search params. */
export function parsePagination(req: NextRequest, defaults = { page: 1, pageSize: 50 }) {
  const url = new URL(req.url);
  const page = Math.max(1, Number(url.searchParams.get("page")) || defaults.page);
  const pageSize = Math.min(100, Math.max(1, Number(url.searchParams.get("pageSize")) || defaults.pageSize));
  return { page, pageSize, skip: (page - 1) * pageSize, take: pageSize };
}

export { ApiError, Unauthorized, Forbidden, NotFound };
