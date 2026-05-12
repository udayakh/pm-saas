import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";

export default async function Page() {
  const user = await getCurrentUser();
  if (user) redirect("/dashboard");

  return (
    <main className="min-h-screen flex items-center justify-center px-6">
      <div className="max-w-xl w-full text-center">
        <div className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1 text-xs text-muted">
          <span className="size-2 rounded-full bg-brand" />
          Multi-tenant project management • Open source
        </div>
        <h1 className="mt-6 text-5xl font-semibold tracking-tight">
          Plan, track, and ship work
        </h1>
        <p className="mt-4 text-muted">
          A Linear/ClickUp/Asana-style starter built with Next.js, Prisma, and Postgres.
          Organizations, RBAC, kanban boards, comments, attachments, realtime updates,
          notifications, and a full audit trail — all in one codebase.
        </p>
        <div className="mt-8 flex items-center justify-center gap-3">
          <Link
            href="/signup"
            className="inline-flex items-center rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white hover:opacity-95"
          >
            Get started
          </Link>
          <Link
            href="/login"
            className="inline-flex items-center rounded-lg border border-border bg-surface px-4 py-2 text-sm font-medium hover:bg-bg"
          >
            Sign in
          </Link>
        </div>
      </div>
    </main>
  );
}
