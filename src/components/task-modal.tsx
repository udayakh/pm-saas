"use client";
import { useEffect, useState, useRef } from "react";
import { Paperclip, Send, Trash2, Eye, EyeOff, Loader2 } from "lucide-react";
import { TaskStatus, TaskPriority, MembershipRole } from "@prisma/client";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Input, Textarea, Select, Label } from "@/components/ui/input";
import { Badge, Avatar } from "@/components/ui/badge";
import { useRealtime } from "@/hooks/use-realtime";
import { useToast } from "@/components/ui/toast";
import { formatRelative } from "@/lib/utils";

interface Comment { id: string; body: string; createdAt: string; author: { id: string; name: string; avatarUrl: string | null } }
interface Attachment { id: string; filename: string; size: number; url: string | null; contentType: string; createdAt: string; uploader: { id: string; name: string } }

interface Props {
  taskId: string;
  currentUser: { id: string; name: string };
  membership: { role: MembershipRole };
  members: { id: string; name: string; avatarUrl: string | null; role: MembershipRole }[];
  labels: { id: string; name: string; color: string }[];
  onClose: () => void;
  onTaskChanged: (task: any) => void;
  onTaskDeleted: (id: string) => void;
}

export function TaskModal({ taskId, currentUser, membership, members, labels, onClose, onTaskChanged, onTaskDeleted }: Props) {
  const toast = useToast();
  const [task, setTask] = useState<any>(null);
  const [comments, setComments] = useState<Comment[]>([]);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<"comments" | "attachments">("comments");
  const [newComment, setNewComment] = useState("");
  const [posting, setPosting] = useState(false);
  const [watching, setWatching] = useState(false);
  const [typers, setTypers] = useState<Record<string, number>>({}); // userId -> lastSeen ms
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isAssignee = task?.assigneeId === currentUser.id;
  const canEdit = membership.role !== "GUEST" || isAssignee;
  const canDelete = membership.role === "OWNER" || membership.role === "ADMIN";
  const canComment = membership.role !== "GUEST" || isAssignee;

  // Initial load
  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      try {
        const [tRes, cRes, aRes] = await Promise.all([
          fetch(`/api/tasks/${taskId}`).then((r) => r.json()),
          fetch(`/api/tasks/${taskId}/comments`).then((r) => r.json()),
          fetch(`/api/tasks/${taskId}/attachments`).then((r) => r.json()),
        ]);
        if (cancelled) return;
        if (tRes.task) setTask(tRes.task);
        setComments(cRes.comments ?? []);
        setAttachments(aRes.attachments ?? []);
        setWatching(Boolean((tRes.task?.watchers ?? []).find?.((w: any) => w.userId === currentUser.id)));
      } catch (e) {
        toast.push("Failed to load task", "err");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, [taskId, currentUser.id]);

  // Realtime sync
  useRealtime(`task:${taskId}`, (msg) => {
    if (msg.kind === "task.updated") {
      setTask((prev: any) => ({ ...prev, ...msg.task }));
    } else if (msg.kind === "comment.created") {
      setComments((prev) => (prev.find((c) => c.id === msg.comment.id) ? prev : [...prev, msg.comment]));
    } else if (msg.kind === "attachment.added") {
      setAttachments((prev) => (prev.find((a) => a.id === msg.attachment.id) ? prev : [msg.attachment, ...prev]));
    } else if (msg.kind === "attachment.removed") {
      setAttachments((prev) => prev.filter((a) => a.id !== msg.attachmentId));
    } else if (msg.kind === "typing") {
      if (msg.userId && msg.userId !== currentUser.id) {
        setTypers((t) => ({ ...t, [msg.userId]: Date.now() }));
      }
    }
  });

  // Prune stale typers every second
  useEffect(() => {
    const id = setInterval(() => {
      setTypers((t) => {
        const now = Date.now();
        const next: typeof t = {};
        for (const [uid, last] of Object.entries(t)) if (now - last < 3000) next[uid] = last;
        return next;
      });
    }, 1000);
    return () => clearInterval(id);
  }, []);

  async function update(patch: Record<string, any>) {
    const res = await fetch(`/api/tasks/${taskId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(patch),
    });
    const data = await res.json();
    if (!res.ok) { toast.push(data?.error?.message ?? "Update failed", "err"); return; }
    setTask(data.task);
    onTaskChanged(data.task);
  }

  async function postComment() {
    if (!newComment.trim()) return;
    setPosting(true);
    try {
      const res = await fetch(`/api/tasks/${taskId}/comments`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ body: newComment }),
      });
      const data = await res.json();
      if (!res.ok) { toast.push(data?.error?.message ?? "Failed to comment", "err"); return; }
      setComments((prev) => (prev.find((c) => c.id === data.comment.id) ? prev : [...prev, data.comment]));
      setNewComment("");
    } finally { setPosting(false); }
  }

  // Lightweight typing indicator — just publish via comment endpoint? We don't have one.
  // Use a side-channel: post to task channel only via realtime. For simplicity we don't
  // have a publish API endpoint, so typing remains a stub that reads incoming events.

  async function uploadFiles(files: FileList) {
    for (const file of Array.from(files)) {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch(`/api/tasks/${taskId}/attachments`, { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) { toast.push(data?.error?.message ?? "Upload failed", "err"); continue; }
      setAttachments((prev) => (prev.find((a) => a.id === data.attachment.id) ? prev : [data.attachment, ...prev]));
    }
  }

  async function deleteAttachment(id: string) {
    const res = await fetch(`/api/tasks/${taskId}/attachments?attachmentId=${id}`, { method: "DELETE" });
    if (!res.ok) { toast.push("Delete failed", "err"); return; }
    setAttachments((prev) => prev.filter((a) => a.id !== id));
  }

  async function toggleWatch() {
    const res = await fetch(`/api/tasks/${taskId}/watch`, { method: watching ? "DELETE" : "POST" });
    if (res.ok) setWatching(!watching);
  }

  async function deleteTask() {
    if (!confirm("Delete this task?")) return;
    const res = await fetch(`/api/tasks/${taskId}`, { method: "DELETE" });
    if (res.ok) { onTaskDeleted(taskId); onClose(); }
  }

  return (
    <Modal open onClose={onClose} size="xl" title={loading ? "Loading…" : task?.title ?? "Task"}>
      {loading || !task ? (
        <div className="p-8 text-center text-muted"><Loader2 className="size-5 animate-spin inline" /></div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-0">
          {/* Main column */}
          <div className="md:col-span-2 p-5 space-y-4">
            <Input
              defaultValue={task.title}
              disabled={!canEdit}
              onBlur={(e) => e.target.value !== task.title && update({ title: e.target.value })}
              className="text-base font-semibold"
            />

            <div>
              <Label>Description</Label>
              <Textarea
                defaultValue={task.description ?? ""}
                disabled={!canEdit}
                placeholder="Add a description…"
                onBlur={(e) => (e.target.value || "") !== (task.description || "") && update({ description: e.target.value })}
              />
            </div>

            {/* Tabs */}
            <div className="border-b border-border flex gap-4">
              <button
                onClick={() => setTab("comments")}
                className={`pb-2 text-sm ${tab === "comments" ? "border-b-2 border-brand text-fg" : "text-muted"}`}
              >
                Comments ({comments.length})
              </button>
              <button
                onClick={() => setTab("attachments")}
                className={`pb-2 text-sm ${tab === "attachments" ? "border-b-2 border-brand text-fg" : "text-muted"}`}
              >
                Attachments ({attachments.length})
              </button>
            </div>

            {tab === "comments" && (
              <div className="space-y-3">
                <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
                  {comments.length === 0 && <div className="text-sm text-muted">No comments yet.</div>}
                  {comments.map((c) => (
                    <div key={c.id} className="flex items-start gap-2">
                      <Avatar name={c.author.name} src={c.author.avatarUrl} size={26} />
                      <div className="flex-1 rounded-md border border-border bg-bg/40 p-2">
                        <div className="flex items-center gap-2 text-[11px] text-muted">
                          <span className="font-medium text-fg">{c.author.name}</span>
                          <span>· {formatRelative(c.createdAt)}</span>
                        </div>
                        <div className="mt-1 text-sm whitespace-pre-wrap">{c.body}</div>
                      </div>
                    </div>
                  ))}
                </div>

                {Object.keys(typers).length > 0 && (
                  <div className="text-[11px] text-muted">someone is typing…</div>
                )}

                {canComment && (
                  <div className="flex items-start gap-2">
                    <Avatar name={currentUser.name} size={26} />
                    <div className="flex-1">
                      <Textarea
                        value={newComment}
                        placeholder="Write a comment… use @userId to mention"
                        onChange={(e) => setNewComment(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); postComment(); }
                        }}
                      />
                      <div className="mt-2 flex items-center justify-end">
                        <Button variant="primary" size="sm" disabled={posting || !newComment.trim()} onClick={postComment}>
                          <Send className="size-3.5" /> {posting ? "Posting…" : "Comment"}
                        </Button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {tab === "attachments" && (
              <div className="space-y-2">
                {canEdit && (
                  <label className="flex items-center justify-center gap-2 rounded-md border border-dashed border-border p-4 cursor-pointer hover:bg-bg/40">
                    <Paperclip className="size-4" />
                    <span className="text-sm text-muted">Click to upload (max 25MB)</span>
                    <input
                      type="file"
                      multiple
                      className="hidden"
                      onChange={(e) => e.target.files && uploadFiles(e.target.files)}
                    />
                  </label>
                )}
                {attachments.length === 0 && (
                  <div className="text-sm text-muted">No attachments.</div>
                )}
                {attachments.map((a) => (
                  <div key={a.id} className="flex items-center justify-between rounded-md border border-border bg-bg/40 p-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Paperclip className="size-4 text-muted shrink-0" />
                      <div className="min-w-0">
                        {a.url ? (
                          <a href={a.url} target="_blank" rel="noreferrer" className="text-sm truncate hover:underline">{a.filename}</a>
                        ) : (
                          <span className="text-sm truncate">{a.filename}</span>
                        )}
                        <div className="text-[11px] text-muted">{(a.size / 1024).toFixed(1)} KB · {a.uploader.name}</div>
                      </div>
                    </div>
                    {canEdit && (
                      <button onClick={() => deleteAttachment(a.id)} className="rounded p-1 text-muted hover:bg-bg hover:text-red-400">
                        <Trash2 className="size-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Sidebar */}
          <div className="border-t md:border-t-0 md:border-l border-border p-5 space-y-3 text-sm">
            <div>
              <Label>Status</Label>
              <Select value={task.status} disabled={!canEdit} onChange={(e) => update({ status: e.target.value })}>
                {Object.values(TaskStatus).map((s) => <option key={s} value={s}>{s.replace("_", " ")}</option>)}
              </Select>
            </div>

            <div>
              <Label>Priority</Label>
              <Select value={task.priority} disabled={!canEdit} onChange={(e) => update({ priority: e.target.value })}>
                {Object.values(TaskPriority).map((p) => <option key={p} value={p}>{p}</option>)}
              </Select>
            </div>

            <div>
              <Label>Assignee</Label>
              <Select
                value={task.assigneeId ?? ""}
                disabled={!canEdit}
                onChange={(e) => update({ assigneeId: e.target.value || null })}
              >
                <option value="">Unassigned</option>
                {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </Select>
            </div>

            <div>
              <Label>Due date</Label>
              <Input
                type="date"
                disabled={!canEdit}
                defaultValue={task.dueDate ? new Date(task.dueDate).toISOString().slice(0, 10) : ""}
                onBlur={(e) => update({ dueDate: e.target.value ? new Date(e.target.value) : null })}
              />
            </div>

            <div>
              <Label>Labels</Label>
              <div className="flex flex-wrap gap-1.5">
                {labels.map((l) => {
                  const on = (task.labels ?? []).some((x: any) => x.id === l.id);
                  return (
                    <button
                      key={l.id}
                      type="button"
                      disabled={!canEdit}
                      onClick={() => {
                        const next = on
                          ? (task.labels ?? []).filter((x: any) => x.id !== l.id).map((x: any) => x.id)
                          : [...(task.labels ?? []).map((x: any) => x.id), l.id];
                        update({ labelIds: next });
                      }}
                      className={`rounded border px-1.5 py-0.5 text-[10px] font-medium transition ${on ? "" : "opacity-40 hover:opacity-100"}`}
                      style={{ backgroundColor: `${l.color}1a`, color: l.color, borderColor: `${l.color}66` }}
                    >
                      {l.name}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-2 border-t border-border space-y-2">
              <Button variant="ghost" size="sm" className="w-full justify-start" onClick={toggleWatch}>
                {watching ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                {watching ? "Stop watching" : "Watch task"}
              </Button>
              {canDelete && (
                <Button variant="danger" size="sm" className="w-full justify-start" onClick={deleteTask}>
                  <Trash2 className="size-4" /> Delete task
                </Button>
              )}
            </div>

            <div className="pt-2 text-[11px] text-muted">
              Created {formatRelative(task.createdAt)} by {task.createdBy?.name}
              <br />Updated {formatRelative(task.updatedAt)}
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
