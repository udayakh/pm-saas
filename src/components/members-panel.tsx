"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2, Mail } from "lucide-react";
import { MembershipRole } from "@prisma/client";
import { Button } from "@/components/ui/button";
import { Input, Select, Label } from "@/components/ui/input";
import { Avatar, Badge } from "@/components/ui/badge";
import { useToast } from "@/components/ui/toast";

interface Member {
  id: string;
  role: MembershipRole;
  user: { id: string; name: string; email: string; avatarUrl: string | null };
}

interface Invitation { id: string; email: string; role: MembershipRole; createdAt: string; expiresAt: string }

export function MembersPanel({
  organizationId, currentUserId, currentRole, members, invitations,
}: {
  organizationId: string;
  currentUserId: string;
  currentRole: MembershipRole;
  members: Member[];
  invitations: Invitation[];
}) {
  const router = useRouter();
  const toast = useToast();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<MembershipRole>(MembershipRole.MEMBER);
  const [busy, setBusy] = useState(false);

  const canInvite = currentRole === "OWNER" || currentRole === "ADMIN";
  const canChangeRole = currentRole === "OWNER";
  const canRemove = currentRole === "OWNER" || currentRole === "ADMIN";

  async function invite(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch(`/api/organizations/${organizationId}/invitations`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, role }),
      });
      const data = await res.json();
      if (!res.ok) { toast.push(data?.error?.message ?? "Invite failed", "err"); return; }
      toast.push("Invitation sent (check server console in dev)");
      setEmail("");
      router.refresh();
    } finally { setBusy(false); }
  }

  async function updateRole(userId: string, newRole: MembershipRole) {
    const res = await fetch(`/api/organizations/${organizationId}/members?userId=${userId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ role: newRole }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      toast.push(data?.error?.message ?? "Role change failed", "err");
      return;
    }
    toast.push("Role updated");
    router.refresh();
  }

  async function remove(userId: string) {
    if (!confirm("Remove this member?")) return;
    const res = await fetch(`/api/organizations/${organizationId}/members?userId=${userId}`, { method: "DELETE" });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      toast.push(data?.error?.message ?? "Remove failed", "err");
      return;
    }
    toast.push("Removed");
    router.refresh();
  }

  async function revokeInvitation(id: string) {
    await fetch(`/api/organizations/${organizationId}/invitations?invitationId=${id}`, { method: "DELETE" });
    router.refresh();
  }

  return (
    <div className="space-y-6">
      {canInvite && (
        <section className="rounded-lg border border-border bg-surface p-4">
          <h2 className="text-sm font-semibold mb-3">Invite people</h2>
          <form onSubmit={invite} className="flex items-end gap-2 flex-wrap">
            <div className="flex-1 min-w-[200px]">
              <Label htmlFor="invite-email">Email</Label>
              <Input id="invite-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="invite-role">Role</Label>
              <Select id="invite-role" value={role} onChange={(e) => setRole(e.target.value as MembershipRole)} className="w-32">
                {Object.values(MembershipRole).map((r) => <option key={r} value={r}>{r}</option>)}
              </Select>
            </div>
            <Button variant="primary" type="submit" disabled={busy}>{busy ? "Sending…" : "Send invite"}</Button>
          </form>
        </section>
      )}

      <section className="rounded-lg border border-border bg-surface">
        <h2 className="px-4 py-3 text-sm font-semibold border-b border-border">Active members</h2>
        <div className="divide-y divide-border">
          {members.map((m) => (
            <div key={m.id} className="flex items-center gap-3 p-3">
              <Avatar name={m.user.name} src={m.user.avatarUrl} size={32} />
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium truncate">{m.user.name}</div>
                <div className="text-xs text-muted truncate">{m.user.email}</div>
              </div>
              {canChangeRole && m.user.id !== currentUserId ? (
                <Select value={m.role} onChange={(e) => updateRole(m.user.id, e.target.value as MembershipRole)} className="w-28">
                  {Object.values(MembershipRole).map((r) => <option key={r} value={r}>{r}</option>)}
                </Select>
              ) : (
                <Badge>{m.role}</Badge>
              )}
              {canRemove && m.user.id !== currentUserId && (
                <button onClick={() => remove(m.user.id)} className="rounded p-1 text-muted hover:bg-bg hover:text-red-400" title="Remove">
                  <Trash2 className="size-4" />
                </button>
              )}
            </div>
          ))}
        </div>
      </section>

      {invitations.length > 0 && (
        <section className="rounded-lg border border-border bg-surface">
          <h2 className="px-4 py-3 text-sm font-semibold border-b border-border">Pending invitations</h2>
          <div className="divide-y divide-border">
            {invitations.map((i) => (
              <div key={i.id} className="flex items-center gap-3 p-3">
                <Mail className="size-4 text-muted" />
                <div className="min-w-0 flex-1">
                  <div className="text-sm truncate">{i.email}</div>
                  <div className="text-xs text-muted">Expires {new Date(i.expiresAt).toLocaleDateString()}</div>
                </div>
                <Badge>{i.role}</Badge>
                {canInvite && (
                  <button onClick={() => revokeInvitation(i.id)} className="rounded p-1 text-muted hover:bg-bg hover:text-red-400">
                    <Trash2 className="size-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
