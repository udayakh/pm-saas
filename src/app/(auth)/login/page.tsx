"use client";
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";

export default function LoginPage() {
  const router = useRouter();
  const sp = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error?.message ?? "Login failed.");
        return;
      }
      router.push(sp.get("next") ?? "/dashboard");
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold">Welcome back</h1>
        <p className="text-sm text-muted mt-1">Sign in to your workspace.</p>
      </div>

      <div>
        <Label htmlFor="email">Email</Label>
        <Input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>

      <div>
        <Label htmlFor="password">Password</Label>
        <Input id="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
      </div>

      {error && <div className="rounded-md border border-red-500/30 bg-red-500/10 p-2 text-xs text-red-300">{error}</div>}

      <Button type="submit" variant="primary" className="w-full" disabled={submitting}>
        {submitting ? "Signing in…" : "Sign in"}
      </Button>

      <div className="flex items-center justify-between text-xs">
        <Link href="/forgot-password" className="text-muted hover:text-fg">Forgot password?</Link>
        <Link href="/signup" className="text-muted hover:text-fg">Create account</Link>
      </div>

      <div className="rounded-md border border-border bg-bg/50 p-3 text-xs text-muted">
        <div className="font-medium text-fg mb-1">Demo accounts</div>
        <div>owner@demo.dev · admin@demo.dev · member@demo.dev · guest@demo.dev</div>
        <div className="opacity-70">password: <code>password123</code></div>
      </div>
    </form>
  );
}
