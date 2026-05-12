import { MembershipRole } from "@prisma/client";

/**
 * Permission catalog. Each permission maps to the *minimum* roles allowed
 * to perform it. The matrix is defined positively (rather than via role
 * hierarchy) so we can add edge cases without changing the hierarchy.
 */
export const PERMISSIONS = {
  // Organization
  "org:update":          [MembershipRole.OWNER, MembershipRole.ADMIN],
  "org:delete":          [MembershipRole.OWNER],
  "org:invite_member":   [MembershipRole.OWNER, MembershipRole.ADMIN],
  "org:remove_member":   [MembershipRole.OWNER, MembershipRole.ADMIN],
  "org:change_role":     [MembershipRole.OWNER],

  // Projects
  "project:create":      [MembershipRole.OWNER, MembershipRole.ADMIN, MembershipRole.MEMBER],
  "project:update":      [MembershipRole.OWNER, MembershipRole.ADMIN, MembershipRole.MEMBER],
  "project:delete":      [MembershipRole.OWNER],

  // Tasks
  "task:create":         [MembershipRole.OWNER, MembershipRole.ADMIN, MembershipRole.MEMBER],
  "task:update":         [MembershipRole.OWNER, MembershipRole.ADMIN, MembershipRole.MEMBER],
  "task:delete":         [MembershipRole.OWNER, MembershipRole.ADMIN],
  "task:assign":         [MembershipRole.OWNER, MembershipRole.ADMIN, MembershipRole.MEMBER],

  // Comments — guests can comment only on tasks they're assigned to
  // (enforced by `canActOnTask` below, not here).
  "task:comment":        [MembershipRole.OWNER, MembershipRole.ADMIN, MembershipRole.MEMBER, MembershipRole.GUEST],

  // Labels
  "label:manage":        [MembershipRole.OWNER, MembershipRole.ADMIN, MembershipRole.MEMBER],

  // Attachments
  "attachment:upload":   [MembershipRole.OWNER, MembershipRole.ADMIN, MembershipRole.MEMBER],
  "attachment:delete":   [MembershipRole.OWNER, MembershipRole.ADMIN, MembershipRole.MEMBER],
} as const;

export type Permission = keyof typeof PERMISSIONS;

export function roleHas(role: MembershipRole, permission: Permission): boolean {
  return (PERMISSIONS[permission] as readonly MembershipRole[]).includes(role);
}

/**
 * Guests are intentionally restricted: they can only *see* and *comment on*
 * tasks where they are the assignee. Use this helper anywhere a guest might
 * be touching a task.
 */
export function canViewTask(role: MembershipRole, isAssignee: boolean): boolean {
  if (role === MembershipRole.GUEST) return isAssignee;
  return true;
}

export function canActOnTask(
  role: MembershipRole,
  isAssignee: boolean,
  permission: Permission
): boolean {
  if (!roleHas(role, permission)) return false;
  if (role === MembershipRole.GUEST) {
    // guests only act on tasks they're assigned to
    return isAssignee;
  }
  return true;
}

export class PermissionError extends Error {
  status = 403;
  constructor(message = "You don't have permission to perform this action.") {
    super(message);
    this.name = "PermissionError";
  }
}

export function assertPermission(role: MembershipRole, permission: Permission): void {
  if (!roleHas(role, permission)) throw new PermissionError();
}
