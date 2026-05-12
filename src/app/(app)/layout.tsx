import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { Sidebar } from "@/components/sidebar";
import { ToastProvider } from "@/components/ui/toast";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const memberships = await prisma.membership.findMany({
    where: { userId: user.id, organization: { deletedAt: null } },
    include: { organization: { select: { id: true, name: true, slug: true } } },
    orderBy: { createdAt: "asc" },
  });

  // Pick the first org as the "active" org. In a real app you'd persist the
  // active org id on the user or in a cookie.
  const activeOrg = memberships[0]?.organization;

  const projects = activeOrg
    ? await prisma.project.findMany({
        where: { organizationId: activeOrg.id, deletedAt: null },
        select: { id: true, name: true, color: true },
        orderBy: { createdAt: "desc" },
        take: 20,
      })
    : [];

  const unread = await prisma.notification.count({
    where: { recipientId: user.id, readAt: null },
  });

  return (
    <ToastProvider>
      <div className="flex min-h-screen">
        <Sidebar
          user={{ id: user.id, name: user.name, email: user.email, avatarUrl: user.avatarUrl }}
          memberships={memberships.map((m) => ({ role: m.role, organization: m.organization }))}
          activeOrgId={activeOrg?.id ?? null}
          projects={projects}
          unread={unread}
        />
        <main className="flex-1 min-w-0">{children}</main>
      </div>
    </ToastProvider>
  );
}
