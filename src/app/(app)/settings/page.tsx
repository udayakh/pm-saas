"use client";
import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { useAuth } from "@/hooks/use-auth";

export default function SettingsPage() {
  const router = useRouter();
  const toast = useToast();
  const { user, memberships, loading } = useAuth();
  const active = memberships[0];

  const [orgName, setOrgName] = useState("");
  useEffect(() => { if (active) setOrgName(active.organization.name); }, [active]);

  const [newOrgName, setNewOrgName] = useState("");
  const [creating, setCreating] = useState(false);

  if (loading) return <div className="p-6 text-sm text-muted">Loading…</div>;

  const canUpdate = active && (active.role === "OWNER" || active.role === "ADMIN");

  async function saveOrg() {
    if (!active) return;
    const res = await fetch(`/api/organizations/${active.organization.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: orgName }),
    });
    const data = await res.json();
    if (!res.ok) { toast.push(data?.error?.message ?? "Save failed", "err"); return; }
    toast.push("Workspace updated");
    router.refresh();
  }

  async function createOrg(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    try {
      const res = await fetch("/api/organizations", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: newOrgName }),
      });
      const data = await res.json();
      if (!res.ok) { toast.push(data?.error?.message ?? "Create failed", "err"); return; }
      toast.push("Workspace created");
      router.refresh();
    } finally { setCreating(false); }
  }

  return (
    <div className="p-6 max-w-3xl space-y-8">
      <header>
        <h1 className="text-2xl font-semibold">Settings</h1>
      </header>

      <section className="rounded-lg border border-border bg-surface p-5 space-y-3">
        <h2 className="text-sm font-semibold">Account</h2>
        <div>
          <Label>Name</Label>
          <Input value={user?.name ?? ""} disabled />
        </div>
        <div>
          <Label>Email</Label>
          <Input value={user?.email ?? ""} disabled />
        </div>
      </section>

      {active && (
        <section className="rounded-lg border border-border bg-surface p-5 space-y-3">
          <h2 className="text-sm font-semibold">Workspace</h2>
          <div>
            <Label>Name</Label>
            <Input value={orgName} disabled={!canUpdate} onChange={(e) => setOrgName(e.target.value)} />
          </div>
          <div>
            <Label>Slug</Label>
            <Input value={active.organization.slug} disabled />
          </div>
          {canUpdate && <Button variant="primary" size="sm" onClick={saveOrg}>Save</Button>}
        </section>
      )}

      <section id="create-org" className="rounded-lg border border-border bg-surface p-5 space-y-3">
        <h2 className="text-sm font-semibold">Create a new workspace</h2>
        <form onSubmit={createOrg} className="flex items-end gap-2 flex-wrap">
          <div className="flex-1 min-w-[200px]">
            <Label>Workspace name</Label>
            <Input required value={newOrgName} onChange={(e) => setNewOrgName(e.target.value)} />
          </div>
          <Button variant="primary" type="submit" disabled={creating}>{creating ? "Creating…" : "Create"}</Button>
        </form>
      </section>
    </div>
  );
}
