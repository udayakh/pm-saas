import { PrismaClient, MembershipRole, ProjectStatus, TaskStatus, TaskPriority } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  console.log("→ Resetting demo data...");
  // Order matters: child tables first
  await prisma.activityEvent.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.attachment.deleteMany();
  await prisma.comment.deleteMany();
  await prisma.taskWatcher.deleteMany();
  await prisma.taskLabel.deleteMany();
  await prisma.task.deleteMany();
  await prisma.label.deleteMany();
  await prisma.project.deleteMany();
  await prisma.invitation.deleteMany();
  await prisma.membership.deleteMany();
  await prisma.session.deleteMany();
  await prisma.passwordResetToken.deleteMany();
  await prisma.organization.deleteMany();
  await prisma.user.deleteMany();

  const hash = (pw: string) => bcrypt.hash(pw, 12);

  console.log("→ Creating users...");
  const [owner, admin, member, guest] = await Promise.all([
    prisma.user.create({ data: { email: "owner@demo.dev",  name: "Olivia Owner",  passwordHash: await hash("password123") } }),
    prisma.user.create({ data: { email: "admin@demo.dev",  name: "Adam Admin",    passwordHash: await hash("password123") } }),
    prisma.user.create({ data: { email: "member@demo.dev", name: "Maya Member",   passwordHash: await hash("password123") } }),
    prisma.user.create({ data: { email: "guest@demo.dev",  name: "Gabe Guest",    passwordHash: await hash("password123") } }),
  ]);

  console.log("→ Creating organization...");
  const org = await prisma.organization.create({
    data: {
      name: "Acme Co.",
      slug: "acme",
      createdById: owner.id,
      memberships: {
        create: [
          { userId: owner.id,  role: MembershipRole.OWNER },
          { userId: admin.id,  role: MembershipRole.ADMIN },
          { userId: member.id, role: MembershipRole.MEMBER },
          { userId: guest.id,  role: MembershipRole.GUEST },
        ],
      },
    },
  });

  console.log("→ Creating labels...");
  const [bug, feature, urgent] = await Promise.all([
    prisma.label.create({ data: { organizationId: org.id, name: "bug",     color: "#ef4444" } }),
    prisma.label.create({ data: { organizationId: org.id, name: "feature", color: "#22c55e" } }),
    prisma.label.create({ data: { organizationId: org.id, name: "urgent",  color: "#f97316" } }),
  ]);

  console.log("→ Creating projects...");
  const web = await prisma.project.create({
    data: {
      organizationId: org.id,
      name: "Website Redesign",
      description: "Marketing site refresh for Q4.",
      status: ProjectStatus.ACTIVE,
      color: "#6366F1",
      createdById: owner.id,
    },
  });

  const mobile = await prisma.project.create({
    data: {
      organizationId: org.id,
      name: "Mobile App v2",
      description: "Native iOS + Android rewrite.",
      status: ProjectStatus.PLANNING,
      color: "#10B981",
      createdById: admin.id,
    },
  });

  console.log("→ Creating tasks...");
  const taskSeeds = [
    { title: "Audit current site copy",      status: TaskStatus.DONE,        priority: TaskPriority.MEDIUM, project: web,    assignee: member,  labels: [feature] },
    { title: "Design new landing page",      status: TaskStatus.IN_PROGRESS, priority: TaskPriority.HIGH,   project: web,    assignee: member,  labels: [feature, urgent] },
    { title: "Fix mobile nav overlap",       status: TaskStatus.TODO,        priority: TaskPriority.HIGH,   project: web,    assignee: admin,   labels: [bug] },
    { title: "Set up CI for mobile builds",  status: TaskStatus.BACKLOG,     priority: TaskPriority.LOW,    project: mobile, assignee: admin,   labels: [] },
    { title: "Spec auth flow",               status: TaskStatus.IN_REVIEW,   priority: TaskPriority.MEDIUM, project: mobile, assignee: owner,   labels: [feature] },
    { title: "Onboarding screens",           status: TaskStatus.TODO,        priority: TaskPriority.NONE,   project: mobile, assignee: null,    labels: [] },
  ];

  for (const [i, t] of taskSeeds.entries()) {
    await prisma.task.create({
      data: {
        organizationId: org.id,
        projectId: t.project.id,
        title: t.title,
        status: t.status,
        priority: t.priority,
        position: i,
        createdById: owner.id,
        assigneeId: t.assignee?.id ?? null,
        dueDate: t.priority === TaskPriority.HIGH ? new Date(Date.now() + 1000 * 60 * 60 * 24 * 3) : null,
        labels: t.labels.length
          ? { create: t.labels.map((l) => ({ labelId: l.id })) }
          : undefined,
      },
    });
  }

  console.log("✓ Seed complete");
  console.log("\nDemo accounts (password = 'password123'):");
  console.log("  owner@demo.dev   (OWNER)");
  console.log("  admin@demo.dev   (ADMIN)");
  console.log("  member@demo.dev  (MEMBER)");
  console.log("  guest@demo.dev   (GUEST)");
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(async () => { await prisma.$disconnect(); });
