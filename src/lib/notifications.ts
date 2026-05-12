import { NotificationType, Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { publish } from "./realtime";

interface NotifyArgs {
  recipientId: string;
  type: NotificationType;
  title: string;
  body?: string;
  link?: string;
  metadata?: Prisma.InputJsonValue;
}

export async function notify(args: NotifyArgs) {
  const n = await prisma.notification.create({
    data: {
      recipientId: args.recipientId,
      type: args.type,
      title: args.title,
      body: args.body,
      link: args.link,
      metadata: args.metadata ?? Prisma.JsonNull,
    },
  });
  // Push a realtime event on the recipient's personal channel
  publish(`user:${args.recipientId}`, { kind: "notification", notification: n });
  return n;
}

export async function notifyMany(args: NotifyArgs[]) {
  await Promise.all(args.map((a) => notify(a)));
}

/** Parse @mentions of the form @userId in comment bodies. Returns unique user ids. */
export function extractMentionIds(body: string): string[] {
  const set = new Set<string>();
  const re = /@([a-z0-9]{10,})/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(body)) !== null) set.add(m[1]);
  return [...set];
}
