"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label, Textarea } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";

export function CreateProjectForm({ organizationId, canCreate }: { organizationId: string; canCreate: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [color, setColor] = useState("#6366F1");
  const [busy, setBusy] = useState(false);

  if (!canCreate) {
    return <div className="text-sm text-muted">Your role doesn't allow creating projects.</div>;
  }

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="flex w-full items-center gap-2 text-sm text-muted hover:text-fg"
      >
        <Plus className="size-4" /> New project
      </button>
    );
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ organizationId, name, description, color }),
      });
      const data = await res.json();
      if (!res.ok) { toast.push(data?.error?.message ?? "Failed to create project", "err"); return; }
      toast.push("Project created");
      setName(""); setDescription(""); setOpen(false);
      router.refresh();
    } finally { setBusy(false); }
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <div>
        <Label htmlFor="pname">Project name</Label>
        <Input id="pname" required value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div>
        <Label htmlFor="pdesc">Description (optional)</Label>
        <Textarea id="pdesc" value={description} onChange={(e) => setDescription(e.target.value)} />
      </div>
      <div className="flex items-center gap-3">
        <Label>Color</Label>
        <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="size-8 rounded border border-border bg-surface" />
      </div>
      <div className="flex items-center gap-2">
        <Button type="submit" variant="primary" disabled={busy}>{busy ? "Creating…" : "Create project"}</Button>
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
      </div>
    </form>
  );
}
