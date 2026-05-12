"use client";
import { CalendarClock, MessageSquare, Paperclip, ListChecks } from "lucide-react";
import { TaskStatus, TaskPriority } from "@prisma/client";
import { Badge, Avatar } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export interface TaskSummary {
  id: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  dueDate: Date | string | null;
  assigneeId: string | null;
  assignee: { id: string; name: string; avatarUrl: string | null } | null;
  labels: { id: string; name: string; color: string }[];
  _count: { comments: number; attachments: number; subtasks: number };
}

const PRIORITY_COLOR: Record<TaskPriority, string> = {
  NONE:   "#94a3b8",
  LOW:    "#22c55e",
  MEDIUM: "#eab308",
  HIGH:   "#f97316",
  URGENT: "#ef4444",
};

export function TaskCard({ task, draggable, onClick }: { task: TaskSummary; draggable: boolean; onClick: () => void }) {
  const dueDate = task.dueDate ? new Date(task.dueDate) : null;
  const overdue = dueDate ? dueDate.getTime() < Date.now() && task.status !== "DONE" && task.status !== "CANCELLED" : false;

  return (
    <button
      type="button"
      draggable={draggable}
      onDragStart={(e) => e.dataTransfer.setData("text/task-id", task.id)}
      onClick={onClick}
      className="w-full text-left rounded-md border border-border bg-surface p-3 hover:border-brand/50 transition cursor-grab active:cursor-grabbing"
    >
      {task.labels.length > 0 && (
        <div className="mb-1.5 flex flex-wrap gap-1">
          {task.labels.map((l) => (
            <Badge key={l.id} color={l.color}>{l.name}</Badge>
          ))}
        </div>
      )}

      <div className="flex items-start gap-2">
        <span
          className="mt-1 size-2 shrink-0 rounded-full"
          style={{ background: PRIORITY_COLOR[task.priority] }}
          title={`Priority: ${task.priority}`}
        />
        <span className="text-sm leading-snug">{task.title}</span>
      </div>

      <div className="mt-2 flex items-center justify-between text-[11px] text-muted">
        <div className="flex items-center gap-2">
          {dueDate && (
            <span className={cn("inline-flex items-center gap-1", overdue && "text-red-400")}>
              <CalendarClock className="size-3" />
              {dueDate.toLocaleDateString(undefined, { month: "short", day: "numeric" })}
            </span>
          )}
          {task._count.comments > 0 && (
            <span className="inline-flex items-center gap-0.5"><MessageSquare className="size-3" />{task._count.comments}</span>
          )}
          {task._count.attachments > 0 && (
            <span className="inline-flex items-center gap-0.5"><Paperclip className="size-3" />{task._count.attachments}</span>
          )}
          {task._count.subtasks > 0 && (
            <span className="inline-flex items-center gap-0.5"><ListChecks className="size-3" />{task._count.subtasks}</span>
          )}
        </div>
        {task.assignee && <Avatar name={task.assignee.name} src={task.assignee.avatarUrl} size={20} />}
      </div>
    </button>
  );
}
