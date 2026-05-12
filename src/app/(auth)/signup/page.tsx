"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";

export default function SignupPage() {
  const router = useRouter();
  const [form, setForm] = useState({ name: "", email: "", password: "", organizationName: "" });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function set<K extends keyof typeof form>(k: K, v: string) {
    setForm((f) => ({ ...f, [k]: v }));
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) { setError(data?.error?.message ?? "Signup failed."); return; }
      router.push("/dashboard");
      router.refresh();
    } finally { setSubmitting(false); }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold">Create your workspace</h1>
        <p className="text-sm text-muted mt-1">Get started with a free workspace.</p>
      </div>

      <div>
        <Label htmlFor="name">Your name</Label>
        <Input id="name" required value={form.name} onChange={(e) => set("name", e.target.value)} />
      </div>

      <div>
        <Label htmlFor="email">Work email</Label>
        <Input id="email" type="email" required value={form.email} onChange={(e) => set("email", e.target.value)} />
      </div>

      <div>
        <Label htmlFor="password">Password (8+ characters)</Label>
        <Input id="password" type="password" required minLength={8} value={form.password} onChange={(e) => set("password", e.target.value)} />
      </div>

      <div>
        <Label htmlFor="org">Workspace name</Label>
        <Input id="org" placeholder="Acme Co." value={form.organizationName} onChange={(e) => set("organizationName", e.target.value)} />
      </div>

      {error && <div className="rounded-md border border-red-500/30 bg-red-500/10 p-2 text-xs text-red-300">{error}</div>}

      <Button type="submit" variant="primary" className="w-full" disabled={submitting}>
        {submitting ? "Creating…" : "Create workspace"}
      </Button>

      <div className="text-center text-xs">
        <Link href="/login" className="text-muted hover:text-fg">Already have an account? Sign in</Link>
      </div>
    </form>
  );
}
