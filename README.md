# PM SaaS — Production-style Project Management

A Linear/ClickUp/Asana-style multi-tenant project management application built with **Next.js 15 (App Router) · TypeScript · Prisma · PostgreSQL**.

The focus here is **backend architecture and real-world SaaS patterns**, not visual polish: multi-tenant data isolation, role-based access control, audit trails, realtime collaboration, and a clean separation of concerns that you can extend toward production.

---

## What's inside

| Area | Implementation |
|---|---|
| **Auth** | Hybrid JWT cookie + server-side `Session` rows (supports revocation). bcrypt password hashing. Forgot/reset password flow. |
| **Multi-tenancy** | Every tenant-scoped table carries `organizationId` and is indexed on it. Membership join table is the **only** source of access truth. |
| **RBAC** | Four roles (Owner / Admin / Member / Guest). Permission matrix in `src/lib/rbac.ts`. Guests can **only** view/comment on tasks they're assigned to — enforced at API layer + in queries. |
| **Projects + Tasks** | Status, priority, due date, labels, assignee, parent task (subtasks), watchers, comments, attachments. |
| **Realtime** | Server-Sent Events with per-channel authorization. Pub/sub interface in `src/lib/realtime.ts` swaps cleanly to Redis/Ably/Pusher. |
| **Notifications** | Server-generated on assignment, status change, comment, mention. Surfaces live in the UI via the user's private SSE channel. |
| **Activity log** | Append-only audit trail of who did what to which entity, with structured metadata. |
| **Search + filter** | Full-text-ish search on title/description + filter by status/priority/assignee/label, sortable, paginated. |
| **File uploads** | Storage abstraction with **local** + **S3** drivers, multipart attach to tasks, soft delete. |
| **UI** | Next.js App Router with sidebar shell, dashboard, kanban board (drag-to-move-status), task modal with comments + attachments, members admin, notifications center. |

---

## Quick start

### 1. Prerequisites

- Node.js 20+
- PostgreSQL 14+ running locally (or any reachable Postgres)
- pnpm/npm/yarn

### 2. Install + configure

```bash
git clone <this repo>
cd pm-saas
npm install
cp .env.example .env
```

Edit `.env`:

```env
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/pmsaas?schema=public"
JWT_SECRET="$(openssl rand -base64 48)"
APP_URL="http://localhost:3000"
```

### 3. Migrate + seed

```bash
npm run db:migrate    # creates schema
npm run db:seed       # creates demo org + users
```

### 4. Run

```bash
npm run dev
```

Open <http://localhost:3000> and sign in with any of the seeded accounts (password is `password123` for all):

| Email             | Role   |
|-------------------|--------|
| owner@demo.dev    | OWNER  |
| admin@demo.dev    | ADMIN  |
| member@demo.dev   | MEMBER |
| guest@demo.dev    | GUEST  |

---

## Project layout

```
prisma/
  schema.prisma       # complete data model with indexes, FKs, soft deletes
  seed.ts             # demo organization + users + tasks

src/
  app/
    api/              # all REST endpoints (Next.js route handlers)
      auth/           # signup, login, logout, me, forgot-password
      organizations/[orgId]/
        members/      # list/role/remove
        invitations/  # invite/revoke
      projects/[projectId]/
      tasks/[taskId]/
        comments/
        attachments/
        watch/
      notifications/
      uploads/
      realtime/[channel]/   # SSE
    (auth)/           # public auth pages (login, signup, forgot)
    (app)/            # protected app pages (sidebar shell)
      dashboard/
      projects/[projectId]/  # kanban board
      members/
      settings/
      notifications/

  components/
    sidebar.tsx
    kanban-board.tsx
    task-card.tsx
    task-modal.tsx
    members-panel.tsx
    create-project-form.tsx
    ui/ (button, input, modal, badge, toast)

  hooks/
    use-auth.ts
    use-realtime.ts

  lib/
    prisma.ts         # singleton client
    auth.ts           # JWT + Session hybrid
    password.ts       # bcrypt wrapper
    rbac.ts           # permission matrix + assertions
    validation.ts     # zod schemas (single source of input truth)
    api-error.ts      # typed errors → HTTP responses
    api-handler.ts    # withAuth wrapper + RBAC helpers
    storage.ts        # local + S3 driver interface
    activity.ts       # audit log writer
    notifications.ts  # notification creator + mention parser
    realtime.ts       # pub/sub + SSE stream
    email.ts          # dev stub (logs); wire to Resend/SES in prod
    utils.ts          # cn, formatRelative, initials

  middleware.ts       # protects /dashboard, /projects, etc.
```

---

## Architecture decisions

### Hybrid sessions, not pure JWT

A signed JWT is set as an httpOnly cookie for fast edge-middleware checks (no DB roundtrip). Each JWT references a server-side `Session` row keyed by sha256(token). API handlers always validate the DB row, so revocation/logout/password-reset can **truly** invalidate sessions — something pure JWT can't do without complex deny-lists.

### Membership is the access boundary

Tenant data is read **only** through `Membership`-gated routes. `withAuth()` exposes:

```ts
ctx.requireMembership(organizationId)   // throws 403 if not a member
ctx.requireRole(organizationId, roles)  // throws 403 if not in roles
```

Plus per-permission checks via `assertPermission(role, "task:delete")`. Guest scoping (only their own assigned tasks) is enforced in queries themselves (`where: { assigneeId: user.id }` when `role === GUEST`).

### Permission matrix

Defined positively in `src/lib/rbac.ts`:

| Action | OWNER | ADMIN | MEMBER | GUEST |
|---|---|---|---|---|
| Update organization | ✓ | ✓ | | |
| Delete organization | ✓ | | | |
| Invite / remove members | ✓ | ✓ | | |
| Change member roles | ✓ | | | |
| Create / update projects | ✓ | ✓ | ✓ | |
| Delete projects | ✓ | | | |
| Create / update tasks | ✓ | ✓ | ✓ | only assigned |
| Delete tasks | ✓ | ✓ | | |
| Comment on tasks | ✓ | ✓ | ✓ | only assigned |
| Upload attachments | ✓ | ✓ | ✓ | only assigned |

### Realtime via SSE

Server-Sent Events are simpler to deploy than WebSockets (works over HTTP, plays nicely with Next.js streaming), and they're a perfect fit for one-way server-to-client task updates. The `realtime.ts` pub/sub interface is shaped exactly like Redis Pub/Sub — to scale horizontally, swap the `EventEmitter` for `redis.publish/subscribe` (or any compatible system) without changing call sites.

Channels:

- `project:{id}` — all task events in a project (auth: must be a member)
- `task:{id}` — comments / attachments on a single task
- `user:{id}` — private channel for notifications (auth: must be the user)

### File storage abstraction

`storage.ts` exposes a `StorageDriver` interface with `put / delete / publicUrl`. The local driver writes to `./public/uploads` (served by Next.js static handling). The S3 driver is scaffolded — install `@aws-sdk/client-s3` and implement the marked TODOs.

### Audit trail

`logActivity()` records every meaningful change with `{ actorId, action, taskId?, metadata }`. The dashboard renders the most recent events. Indexes on `(organizationId, createdAt)` and `(taskId, createdAt)` keep it fast.

---

## API surface

All endpoints are JSON; auth is via the `pm_session` cookie. Standard error shape:

```json
{ "error": { "message": "Human-readable message", "code": "machine_code" } }
```

| Method | Path | Notes |
|---|---|---|
| POST | `/api/auth/signup` | Creates user + initial workspace + session |
| POST | `/api/auth/login` | Constant-time-ish password compare |
| POST | `/api/auth/logout` | Revokes the active session |
| GET  | `/api/auth/me` | Current user + memberships |
| POST | `/api/auth/forgot-password` | Always 200 (no user enumeration) |
| PATCH | `/api/auth/forgot-password` | Apply new password + revoke all sessions |
| GET / POST | `/api/organizations` | List user's orgs / create |
| GET / PATCH / DELETE | `/api/organizations/[orgId]` | |
| GET / PATCH / DELETE | `/api/organizations/[orgId]/members?userId=` | |
| GET / POST / DELETE | `/api/organizations/[orgId]/invitations` | |
| GET / POST | `/api/projects?organizationId=` | List/create |
| GET / PATCH / DELETE | `/api/projects/[projectId]` | |
| GET / POST | `/api/tasks` | Full filter + sort + paginate |
| GET / PATCH / DELETE | `/api/tasks/[taskId]` | Diff-aware audit + notify watchers |
| GET / POST | `/api/tasks/[taskId]/comments` | Mention parsing in body |
| GET / POST / DELETE | `/api/tasks/[taskId]/attachments` | Multipart upload, 25MB cap |
| POST / DELETE | `/api/tasks/[taskId]/watch` | Toggle watch |
| GET / PATCH | `/api/notifications` | List + mark read |
| POST | `/api/uploads` | Generic 5MB upload (avatars, etc.) |
| GET | `/api/realtime/[channel]` | SSE stream |

### Task list filtering

```
GET /api/tasks?
  projectId=...&
  status=TODO&status=IN_PROGRESS&     # multi-value supported
  priority=HIGH&
  assigneeId=...&
  labelId=...&
  search=login&
  sortBy=dueDate&sortDir=asc&
  page=1&pageSize=50
```

---

## Things deliberately left as extension points

This is a **starter** — production-grade in shape, but with a handful of clearly-marked seams for the things that need external services or business decisions:

1. **Email transport.** `src/lib/email.ts` logs to console in dev. Wire to Resend/SES/Postmark for prod.
2. **S3 driver.** `src/lib/storage.ts` has the interface and outline — install `@aws-sdk/client-s3` and uncomment.
3. **Horizontal realtime.** Swap the in-process `EventEmitter` in `src/lib/realtime.ts` for Redis Pub/Sub when you go multi-node.
4. **Typing indicators.** The wire format exists (`{ kind: "typing", userId }`) and the modal renders it, but there's no endpoint to publish them from the client — add a small `POST /api/realtime/typing` that authorizes and `publish()`es.
5. **Active workspace selection.** The app currently defaults to the first membership. Persist a `defaultOrganizationId` on `User` or a cookie when you add UI for switching.
6. **Rate limiting.** Add middleware (`upstash/ratelimit` or similar) on `/api/auth/*` and the comment endpoint.
7. **Email-verification flow.** The `emailVerifiedAt` column exists; the flow is wired-up-ready but not surfaced.

---

## Common commands

```bash
npm run dev           # start dev server
npm run build         # production build (runs prisma generate)
npm run db:migrate    # create + apply a new migration
npm run db:reset      # WIPE the DB and re-seed
npm run db:studio     # browse data in Prisma Studio
npm run db:seed       # re-run the seed script
```

---

## Tech stack

- **Next.js 15** (App Router, route handlers, middleware)
- **TypeScript** (strict)
- **PostgreSQL** + **Prisma 5**
- **bcryptjs** + **jsonwebtoken** for auth
- **zod** for input validation
- **Tailwind CSS** + **lucide-react** for UI
- **Server-Sent Events** (no extra runtime) for realtime
