import { ActivityAction, Prisma } from "@prisma/client";
import { prisma } from "./prisma";

interface LogArgs {
  organizationId: string;
  actorId: string | null;
  action: ActivityAction;
  taskId?: string;
  metadata?: Prisma.InputJsonValue;
}

/** Fire-and-forget audit logging. We `await` to keep semantics simple but
 *  this could be queued (BullMQ, Inngest, etc.) for heavy traffic. */
export async function logActivity(args: LogArgs) {
  try {
    await prisma.activityEvent.create({
      data: {
        organizationId: args.organizationId,
        actorId: args.actorId,
        action: args.action,
        taskId: args.taskId ?? null,
        metadata: args.metadata ?? Prisma.JsonNull,
      },
    });
  } catch (e) {
    // Don't let audit failures break the user-facing operation.
    console.error("[activity] failed to log", args.action, e);
  }
}
