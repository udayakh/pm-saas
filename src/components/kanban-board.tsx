"use client";
import { useState, useMemo, useEffect } from "react";
import { Plus, Search, Filter } from "lucide-react";
import { TaskStatus, TaskPriority, MembershipRole } from "@prisma/client";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { TaskCard, TaskSummary } from "@/components/task-card";
import { TaskModal } from "@/components/task-modal";
import { useRealtime } from "@/hooks/use-realtime";
import { useToast } from "@/components/ui/toast";

const COLUMNS: { key: TaskStatus; title: string }[] = [
  { key: "BACKLOG",     title: "Backlog" },
  { key: "TODO",        title: "Todo" },
  { key: "IN_PROGRESS", title: "In progress" },
  { key: "IN_REVIEW",   title: "In review" },
  { key: "DONE",        title: "Done" },
  { key: "CANCELLED",   title: "Cancelled" },
];

interface Props {
  projectId: string;
  currentUser: { id: string; name: string };
  membership: { role: MembershipRole };
  initialTasks: TaskSummary[];
  members: { id: string; name: string; avatarUrl: string | null; role: MembershipRole }[];
  labels: { id: string; name: string; color: string }[];
  autoOpenTaskId: string | null;
}

export function KanbanBoard({ projectId, currentUser, membership, initialTasks, members, labels, autoOpenTaskId }: Props) {
  const toast = useToast();
  const [tasks, setTasks] = useState<TaskSummary[]>(initialTasks);
  const [search, setSearch] = useState("");
  const [filterAssignee, setFilterAssignee] = useState<string>("");
  const [filterPriority, setFilterPriority] = useState<string>("");
  const [filterLabel, setFilterLabel] = useState<string>("");
  const [openTaskId, setOpenTaskId] = useState<string | null>(autoOpenTaskId);
  const [composeStatus, setComposeStatus] = useState<TaskStatus | null>(null);
  const [composeTitle, setComposeTitle] = useState("");

  const canCreate = ["OWNER", "ADMIN", "MEMBER"].includes(membership.role);
  const canEditStatus = (t: TaskSummary) =>
    membership.role !== "GUEST" || t.assigneeId === currentUser.id;

  // Realtime sync — apply server-broadcast events
  useRealtime(`project:${projectId}`, (msg) => {
    if (msg.kind === "task.created") {
      setTasks((prev) => (prev.find((t) => t.id === msg.task.id) ? prev : [...prev, msg.task]));
    } else if (msg.kind === "task.updated") {
      setTasks((prev) => prev.map((t) => (t.id === msg.task.id ? { ...t, ...msg.task } : t)));
    } else if (msg.kind === "task.deleted") {
      setTasks((prev) => prev.filter((t) => t.id !== msg.taskId));
    }
  });

  // Filter + group
  const grouped = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = tasks.filter((t) => {
      if (q && !t.title.toLowerCase().includes(q) && !(t.description ?? "").toLowerCase().includes(q)) return false;
      if (filterAssignee && t.assigneeId !== filterAssignee) return false;
      if (filterPriority && t.priority !== filterPriority) return false;
      if (filterLabel && !t.labels.some((l) => l.id === filterLabel)) return false;
      return true;
    });
    const map = new Map<TaskStatus, TaskSummary[]>();
    COLUMNS.forEach((c) => map.set(c.key, []));
    filtered.forEach((t) => map.get(t.status)?.push(t));
    return map;
  }, [tasks, search, filterAssignee, filterPriority, filterLabel]);

  async function moveTaskTo(taskId: string, status: TaskStatus) {
    // Optimistic
    setTasks((prev) => prev.map((t) => (t.id === taskId ? { ...t, status } : t)));
    const res = await fetch(`/api/tasks/${taskId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status }),
    });
    if (!res.ok) {
      toast.push("Couldn't move task", "err");
      // Roll back from server truth
      const fresh = await fetch(`/api/tasks?projectId=${projectId}`).then((r) => r.json());
      if (fresh.tasks) setTasks(fresh.tasks);
    }
  }

  async function createTask(status: TaskStatus) {
    if (!composeTitle.trim()) return;
    const res = await fetch("/api/tasks", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ projectId, title: composeTitle, status }),
    });
    const data = await res.json();
    if (!res.ok) { toast.push(data?.error?.message ?? "Failed to create task", "err"); return; }
    // We may also receive this via realtime; dedup happens in handler
    setTasks((prev) => (prev.find((t) => t.id === data.task.id) ? prev : [...prev, data.task]));
    setComposeTitle("");
    setComposeStatus(null);
  }

  return (
    <>
      {/* Toolbar */}
      <div className="mb-4 flex items-center gap-2 flex-wrap">
        <div className="relative">
          <Search className="absolute left-2 top-1/2 -translate-y-1/2 size-4 text-muted" />
          <Input
            placeholder="Search tasks…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-8 w-64"
          />
        </div>
        <Select value={filterAssignee} onChange={(e) => setFilterAssignee(e.target.value)} className="w-40">
          <option value="">Any assignee</option>
          {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </Select>
        <Select value={filterPriority} onChange={(e) => setFilterPriority(e.target.value)} className="w-40">
          <option value="">Any priority</option>
          {Object.values(TaskPriority).map((p) => <option key={p} value={p}>{p}</option>)}
        </Select>
        <Select value={filterLabel} onChange={(e) => setFilterLabel(e.target.value)} className="w-40">
          <option value="">Any label</option>
          {labels.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
        </Select>
        {(search || filterAssignee || filterPriority || filterLabel) && (
          <Button variant="ghost" size="sm" onClick={() => { setSearch(""); setFilterAssignee(""); setFilterPriority(""); setFilterLabel(""); }}>
            Clear
          </Button>
        )}
      </div>

      {/* Board */}
      <div className="flex gap-3 overflow-x-auto pb-4">
        {COLUMNS.map((col) => {
          const items = grouped.get(col.key) ?? [];
          return (
            <div
              key={col.key}
              className="w-72 shrink-0 rounded-lg border border-border bg-bg/40 p-2"
              onDragOver={(e) => { e.preventDefault(); }}
              onDrop={(e) => {
                e.preventDefault();
                const taskId = e.dataTransfer.getData("text/task-id");
                const t = tasks.find((x) => x.id === taskId);
                if (taskId && t && t.status !== col.key && canEditStatus(t)) moveTaskTo(taskId, col.key);
              }}
            >
              <div className="flex items-center justify-between px-2 py-1">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">{col.title}</span>
                  <span className="text-[10px] text-muted">{items.length}</span>
                </div>
                {canCreate && (
                  <button
                    onClick={() => setComposeStatus(col.key)}
                    className="rounded p-1 text-muted hover:bg-bg hover:text-fg"
                    aria-label={`Add task to ${col.title}`}
                  >
                    <Plus className="size-4" />
                  </button>
                )}
              </div>

              {/* Inline composer */}
              {composeStatus === col.key && (
                <div className="my-1 rounded-md border border-border bg-surface p-2">
                  <Input
                    autoFocus
                    placeholder="Task title"
                    value={composeTitle}
                    onChange={(e) => setComposeTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") createTask(col.key);
                      if (e.key === "Escape") { setComposeStatus(null); setComposeTitle(""); }
                    }}
                  />
                  <div className="mt-2 flex gap-2">
                    <Button size="sm" variant="primary" onClick={() => createTask(col.key)}>Add</Button>
                    <Button size="sm" variant="ghost" onClick={() => { setComposeStatus(null); setComposeTitle(""); }}>Cancel</Button>
                  </div>
                </div>
              )}

              <div className="space-y-2 max-h-[calc(100vh-200px)] overflow-y-auto pr-1">
                {items.map((t) => (
                  <TaskCard
                    key={t.id}
                    task={t}
                    draggable={canEditStatus(t)}
                    onClick={() => setOpenTaskId(t.id)}
                  />
                ))}
                {items.length === 0 && composeStatus !== col.key && (
                  <div className="px-2 py-4 text-center text-xs text-muted">No tasks</div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {openTaskId && (
        <TaskModal
          taskId={openTaskId}
          currentUser={currentUser}
          membership={membership}
          members={members}
          labels={labels}
          onClose={() => setOpenTaskId(null)}
          onTaskChanged={(updated) => {
            setTasks((prev) => prev.map((t) => (t.id === updated.id ? { ...t, ...updated } : t)));
          }}
          onTaskDeleted={(id) => {
            setTasks((prev) => prev.filter((t) => t.id !== id));
            setOpenTaskId(null);
          }}
        />
      )}
    </>
  );
}
