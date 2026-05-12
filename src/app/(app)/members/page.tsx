import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { MembersPanel } from "@/components/members-panel";

export default async function MembersPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const membership = await prisma.membership.findFirst({
    where: { userId: user.id, organization: { deletedAt: null } },
    include: { organization: true },
    orderBy: { createdAt: "asc" },
  });
  if (!membership) return <div className="p-6">No workspace.</div>;

  const [members, invitations] = await Promise.all([
    prisma.membership.findMany({
      where: { organizationId: membership.organizationId },
      include: { user: { select: { id: true, name: true, email: true, avatarUrl: true } } },
      orderBy: [{ role: "asc" }, { createdAt: "asc" }],
    }),
    prisma.invitation.findMany({
      where: { organizationId: membership.organizationId, status: "PENDING" },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  return (
    <div className="p-6 max-w-5xl">
      <header className="mb-6">
        <h1 className="text-2xl font-semibold">Members</h1>
        <p className="text-sm text-muted mt-1">{membership.organization.name} · {members.length} members</p>
      </header>
      <MembersPanel
        organizationId={membership.organizationId}
        currentUserId={user.id}
        currentRole={membership.role}
        members={members.map((m) => ({ ...m, user: m.user }))}
        invitations={invitations}
      />
    </div>
  );
}
