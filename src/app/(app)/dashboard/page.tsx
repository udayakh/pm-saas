import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { TaskStatus } from "@prisma/client";
import { Badge, Avatar } from "@/components/ui/badge";
import { CreateProjectForm } from "@/components/create-project-form";
import { formatRelative } from "@/lib/utils";

export default async function Dashboard() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const membership = await prisma.membership.findFirst({
    where: { userId: user.id, organization: { deletedAt: null } },
    include: { organization: true },
    orderBy: { createdAt: "asc" },
  });
  if (!membership) {
    return (
      <div className="p-8">
        <h1 className="text-2xl font-semibold">No workspace</h1>
        <p className="text-muted mt-2">You're not a member of any organization yet.</p>
      </div>
    );
  }

  const orgId = membership.organizationId;

  const [projects, openTasks, recentActivity, dueSoon] = await Promise.all([
    prisma.project.findMany({
      where: { organizationId: orgId, deletedAt: null },
      include: {
        _count: { select: { tasks: { where: { deletedAt: null, status: { notIn: [TaskStatus.DONE, TaskStatus.CANCELLED] } } } } },
      },
      orderBy: { createdAt: "desc" },
      take: 6,
    }),
    prisma.task.count({
      where: {
        organizationId: orgId,
        deletedAt: null,
        status: { notIn: [TaskStatus.DONE, TaskStatus.CANCELLED] },
        ...(membership.role === "GUEST" ? { assigneeId: user.id } : {}),
      },
    }),
    prisma.activityEvent.findMany({
      where: { organizationId: orgId },
      include: {
        actor: { select: { id: true, name: true } },
        task: { select: { id: true, title: true, projectId: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 10,
    }),
    prisma.task.findMany({
      where: {
        organizationId: orgId,
        deletedAt: null,
        assigneeId: user.id,
        dueDate: { not: null, lte: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000) },
        status: { notIn: [TaskStatus.DONE, TaskStatus.CANCELLED] },
      },
      include: { project: { select: { id: true, name: true } } },
      orderBy: { dueDate: "asc" },
      take: 5,
    }),
  ]);

  return (
    <div className="p-6 max-w-7xl">
      <header className="mb-6 flex items-end justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-semibold">Good to see you, {user.name.split(" ")[0]}</h1>
          <p className="text-sm text-muted mt-1">{membership.organization.name} · {membership.role.toLowerCase()}</p>
        </div>
      </header>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
        <Stat label="Open tasks" value={openTasks} />
        <Stat label="Projects" value={projects.length} />
        <Stat label="Your role" value={membership.role} />
        <Stat label="Due this week" value={dueSoon.length} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Projects column */}
        <section className="lg:col-span-2 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-muted">Projects</h2>
          </div>
          <div id="new-project" className="rounded-lg border border-border bg-surface p-4">
            <CreateProjectForm organizationId={orgId} canCreate={["OWNER","ADMIN","MEMBER"].includes(membership.role)} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {projects.map((p) => (
              <Link
                key={p.id}
                href={`/projects/${p.id}`}
                className="block rounded-lg border border-border bg-surface p-4 hover:border-brand/50 transition"
              >
                <div className="flex items-center gap-2 mb-2">
                  <span className="size-2.5 rounded-full" style={{ background: p.color ?? "#64748b" }} />
                  <span className="font-medium truncate">{p.name}</span>
                </div>
                <p className="text-xs text-muted line-clamp-2 min-h-[2lh]">{p.description ?? "No description."}</p>
                <div className="mt-3 flex items-center justify-between text-xs">
                  <Badge>{p.status}</Badge>
                  <span className="text-muted">{p._count.tasks} open</span>
                </div>
              </Link>
            ))}
          </div>
        </section>

        {/* Activity + due soon */}
        <section className="space-y-6">
          <div>
            <h2 className="text-sm font-semibold uppercase tracking-wider text-muted mb-2">Due soon</h2>
            <div className="rounded-lg border border-border bg-surface divide-y divide-border">
              {dueSoon.length === 0 && <div className="p-4 text-sm text-muted">Nothing due in the next 7 days.</div>}
              {dueSoon.map((t) => (
                <Link key={t.id} href={`/projects/${t.project.id}?task=${t.id}`} className="flex items-center justify-between p-3 hover:bg-bg/60">
                  <div className="min-w-0">
                    <div className="text-sm truncate">{t.title}</div>
                    <div className="text-[11px] text-muted">{t.project.name}</div>
                  </div>
                  <span className="text-[11px] text-muted shrink-0 ml-2">
                    {t.dueDate ? new Date(t.dueDate).toLocaleDateString() : ""}
                  </span>
                </Link>
              ))}
            </div>
          </div>

          <div>
            <h2 className="text-sm font-semibold uppercase tracking-wider text-muted mb-2">Recent activity</h2>
            <div className="rounded-lg border border-border bg-surface divide-y divide-border">
              {recentActivity.length === 0 && <div className="p-4 text-sm text-muted">No recent activity.</div>}
              {recentActivity.map((a) => (
                <div key={a.id} className="flex items-start gap-2 p-3 text-sm">
                  <Avatar name={a.actor?.name ?? "?"} size={20} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate">
                      <span className="font-medium">{a.actor?.name ?? "System"}</span>
                      <span className="text-muted"> · {humanAction(a.action)}{a.task ? " · " : ""}</span>
                      {a.task && <span className="truncate">{a.task.title}</span>}
                    </div>
                    <div className="text-[11px] text-muted">{formatRelative(a.createdAt)}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-lg border border-border bg-surface p-4">
      <div className="text-[11px] uppercase tracking-wider text-muted">{label}</div>
      <div className="mt-1 text-2xl font-semibold">{value}</div>
    </div>
  );
}

function humanAction(a: string) {
  return a.toLowerCase().replace(/_/g, " ");
}
