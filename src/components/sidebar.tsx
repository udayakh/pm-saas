"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { LayoutDashboard, Folder, Users, Settings, Bell, LogOut, Plus, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { Avatar } from "@/components/ui/badge";
import { useRealtime } from "@/hooks/use-realtime";

interface Props {
  user: { id: string; name: string; email: string; avatarUrl?: string | null };
  memberships: { role: string; organization: { id: string; name: string; slug: string } }[];
  activeOrgId: string | null;
  projects: { id: string; name: string; color: string | null }[];
  unread: number;
}

export function Sidebar({ user, memberships, activeOrgId, projects, unread: initialUnread }: Props) {
  const pathname = usePathname();
  const router = useRouter();
  const [unread, setUnread] = useState(initialUnread);
  const [orgMenuOpen, setOrgMenuOpen] = useState(false);

  // Live-update the notification badge
  useRealtime(`user:${user.id}`, (msg) => {
    if (msg.kind === "notification" && !msg.notification?.readAt) {
      setUnread((u) => u + 1);
    }
  });

  const active = memberships.find((m) => m.organization.id === activeOrgId);

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  const NavItem = ({ href, icon: Icon, children, badge }: { href: string; icon: any; children: React.ReactNode; badge?: number }) => {
    const isActive = pathname === href || pathname.startsWith(href + "/");
    return (
      <Link
        href={href}
        className={cn(
          "flex items-center gap-2 rounded-md px-2 py-1.5 text-sm transition",
          isActive ? "bg-bg text-fg" : "text-muted hover:text-fg hover:bg-bg/60",
        )}
      >
        <Icon className="size-4" />
        <span className="flex-1 truncate">{children}</span>
        {badge ? (
          <span className="rounded-full bg-brand px-1.5 py-0.5 text-[10px] font-medium text-white">{badge}</span>
        ) : null}
      </Link>
    );
  };

  return (
    <aside className="hidden md:flex w-60 shrink-0 flex-col border-r border-border bg-surface">
      {/* Workspace switcher */}
      <div className="relative border-b border-border p-3">
        <button
          onClick={() => setOrgMenuOpen((v) => !v)}
          className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-bg"
        >
          <div className="size-6 rounded-md bg-brand" />
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-medium">{active?.organization.name ?? "No workspace"}</div>
            <div className="text-[10px] uppercase tracking-wide text-muted">{active?.role}</div>
          </div>
          <ChevronDown className="size-4 text-muted" />
        </button>
        {orgMenuOpen && (
          <div className="absolute left-3 right-3 top-full mt-1 z-20 rounded-md border border-border bg-surface shadow-lg">
            {memberships.map((m) => (
              <button
                key={m.organization.id}
                className="flex w-full items-center justify-between px-3 py-2 text-sm hover:bg-bg"
                onClick={() => setOrgMenuOpen(false)}
              >
                <span className="truncate">{m.organization.name}</span>
                <span className="text-[10px] uppercase tracking-wide text-muted">{m.role}</span>
              </button>
            ))}
            <div className="border-t border-border">
              <Link href="/settings#create-org" className="flex items-center gap-2 px-3 py-2 text-sm text-muted hover:bg-bg">
                <Plus className="size-4" /> Create workspace
              </Link>
            </div>
          </div>
        )}
      </div>

      {/* Primary nav */}
      <nav className="space-y-0.5 p-2">
        <NavItem href="/dashboard" icon={LayoutDashboard}>Dashboard</NavItem>
        <NavItem href="/notifications" icon={Bell} badge={unread > 0 ? unread : undefined}>Notifications</NavItem>
        <NavItem href="/members" icon={Users}>Members</NavItem>
        <NavItem href="/settings" icon={Settings}>Settings</NavItem>
      </nav>

      {/* Projects */}
      <div className="mt-4 px-2">
        <div className="flex items-center justify-between px-2 py-1">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">Projects</span>
          <Link href="/dashboard#new-project" className="text-muted hover:text-fg"><Plus className="size-3.5" /></Link>
        </div>
        <div className="mt-1 space-y-0.5">
          {projects.map((p) => (
            <Link
              key={p.id}
              href={`/projects/${p.id}`}
              className={cn(
                "flex items-center gap-2 rounded-md px-2 py-1.5 text-sm",
                pathname === `/projects/${p.id}` ? "bg-bg text-fg" : "text-muted hover:text-fg hover:bg-bg/60",
              )}
            >
              <span className="size-2 rounded-full" style={{ background: p.color ?? "#64748b" }} />
              <span className="truncate">{p.name}</span>
            </Link>
          ))}
          {projects.length === 0 && (
            <div className="px-2 py-1 text-xs text-muted">No projects yet</div>
          )}
        </div>
      </div>

      {/* User */}
      <div className="mt-auto border-t border-border p-2">
        <div className="flex items-center gap-2 rounded-md px-2 py-1.5">
          <Avatar name={user.name} src={user.avatarUrl} size={24} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-xs font-medium">{user.name}</div>
            <div className="truncate text-[10px] text-muted">{user.email}</div>
          </div>
          <button onClick={logout} className="rounded p-1 text-muted hover:bg-bg hover:text-fg" title="Sign out">
            <LogOut className="size-4" />
          </button>
        </div>
      </div>
    </aside>
  );
}
