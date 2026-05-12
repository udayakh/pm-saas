import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { TaskStatus, MembershipRole } from "@prisma/client";
import { KanbanBoard } from "@/components/kanban-board";

type Props = { params: Promise<{ projectId: string }>; searchParams: Promise<{ task?: string }> };

export default async function ProjectPage({ params, searchParams }: Props) {
  const { projectId } = await params;
  const { task: openTaskId } = await searchParams;

  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const project = await prisma.project.findFirst({
    where: { id: projectId, deletedAt: null },
  });
  if (!project) notFound();

  const membership = await prisma.membership.findUnique({
    where: { userId_organizationId: { userId: user.id, organizationId: project.organizationId } },
  });
  if (!membership) notFound();

  // Load tasks scoped per role (guests only see assigned)
  const tasks = await prisma.task.findMany({
    where: {
      projectId,
      deletedAt: null,
      ...(membership.role === MembershipRole.GUEST ? { assigneeId: user.id } : {}),
    },
    include: {
      assignee: { select: { id: true, name: true, avatarUrl: true } },
      labels: { include: { label: true } },
      _count: { select: { comments: true, attachments: true, subtasks: true } },
    },
    orderBy: [{ position: "asc" }, { createdAt: "asc" }],
  });

  const orgMembers = await prisma.membership.findMany({
    where: { organizationId: project.organizationId },
    include: { user: { select: { id: true, name: true, avatarUrl: true } } },
  });

  const labels = await prisma.label.findMany({ where: { organizationId: project.organizationId } });

  const flatTasks = tasks.map((t) => ({ ...t, labels: t.labels.map((tl) => tl.label) }));

  return (
    <div className="p-6">
      <header className="mb-4 flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3">
          <span className="size-3 rounded-full" style={{ background: project.color ?? "#64748b" }} />
          <div>
            <h1 className="text-xl font-semibold">{project.name}</h1>
            <p className="text-xs text-muted">{project.description || "No description"}</p>
          </div>
        </div>
        <Link href="/dashboard" className="text-xs text-muted hover:text-fg">← Back to dashboard</Link>
      </header>

      <KanbanBoard
        projectId={projectId}
        currentUser={{ id: user.id, name: user.name }}
        membership={{ role: membership.role }}
        initialTasks={flatTasks as any}
        members={orgMembers.map((m) => ({ id: m.user.id, name: m.user.name, avatarUrl: m.user.avatarUrl, role: m.role }))}
        labels={labels}
        autoOpenTaskId={openTaskId ?? null}
      />
    </div>
  );
}
