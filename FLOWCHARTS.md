# PM SaaS — Flowcharts

All diagrams use [Mermaid](https://mermaid.js.org/) syntax, which renders in VS Code (with the Markdown Preview Mermaid Support extension), GitHub, and most modern editors.

---

## 1. Overall Architecture

```mermaid
flowchart TD
    Browser["Browser\n(React / Next.js)"]

    subgraph NextJS["Next.js Server"]
        MW["middleware.ts\n(JWT fast-verify, redirect)"]
        Pages["App Pages\n/dashboard  /projects  /members"]
        API["API Route Handlers\n/api/**"]
        WA["withAuth() wrapper\n(session + RBAC)"]
    end

    subgraph Lib["Core Libraries"]
        AUTH["auth.ts\nJWT + Session"]
        RBAC["rbac.ts\nPermission matrix"]
        PRISMA["prisma.ts\nORM client"]
        RT["realtime.ts\nEventEmitter pub/sub"]
        NOTIF["notifications.ts\nCreate + push"]
        STORAGE["storage.ts\nLocal / S3 driver"]
        ACTIVITY["activity.ts\nAudit log writer"]
    end

    DB[("PostgreSQL\n(Docker container)")]

    Browser -- "HTTP request" --> MW
    MW -- "valid JWT → allow" --> Pages
    MW -- "invalid JWT → redirect /login" --> Browser
    Pages -- "fetch()" --> API
    API --> WA
    WA --> AUTH
    WA --> RBAC
    WA --> PRISMA
    PRISMA --> DB
    API --> NOTIF
    NOTIF --> RT
    RT -- "SSE stream\n/api/realtime/[channel]" --> Browser
    API --> STORAGE
    API --> ACTIVITY
    ACTIVITY --> PRISMA
```

---

## 2. Authentication Flow

```mermaid
flowchart TD
    A([User submits login form]) --> B[POST /api/auth/login]
    B --> C{Email exists?}
    C -- No --> D[Return 401]
    C -- Yes --> E{bcrypt.compare\npassword + hash}
    E -- Mismatch --> D
    E -- Match --> F[Create Session row in DB\nstore sha256 of random token]
    F --> G[Sign JWT\npayload: uid + sid]
    G --> H[Set httpOnly cookie\npm_session = JWT]
    H --> I([Redirect to /dashboard])

    subgraph "Every subsequent request"
        J([Browser sends cookie]) --> K[middleware.ts\njwt.verify — no DB call]
        K -- Invalid / expired --> L[Redirect to /login]
        K -- Valid --> M[Allow to page / API]
        M --> N[API: getCurrentUser\nlook up Session row in DB]
        N -- revokedAt set --> O[Return 401]
        N -- expired --> O
        N -- OK --> P[Inject user into handler]
    end

    subgraph "Logout"
        Q([User clicks logout]) --> R[POST /api/auth/logout]
        R --> S[Set Session.revokedAt = now]
        S --> T[Clear cookie maxAge=0]
        T --> U([Redirect to /login])
    end

    subgraph "Forgot password"
        V([User submits email]) --> W[POST /api/auth/forgot-password]
        W --> X[Always return 200\nno user enumeration]
        W --> Y[If user exists:\ncreate PasswordResetToken\nlog link to console in dev]
        Y --> Z[PATCH /api/auth/forgot-password\nwith token + new password]
        Z --> AA[Validate token, not expired, not used]
        AA --> AB[bcrypt new password]
        AB --> AC[Revoke ALL sessions]
        AC --> AD([User must log in again])
    end
```

---

## 3. API Request & RBAC Flow

```mermaid
flowchart TD
    A([Incoming API request]) --> B[withAuth wrapper\nsrc/lib/api-handler.ts]

    B --> C[getCurrentUser\nverify JWT + DB session lookup]
    C -- null --> D[401 Unauthorized]
    C -- User --> E[Inject user into ctx]

    E --> F{Handler calls\nrequireMembership?}
    F -- Yes --> G[SELECT from Membership\nwhere userId + organizationId]
    G -- Not found --> H[403 Forbidden]
    G -- Found --> I[Return membership with role]

    F -- No --> J[Proceed to handler logic]
    I --> K{Handler calls\nassertPermission?}

    K -- Yes --> L{roleHas\nrole, permission}
    L -- false --> M[403 PermissionError]
    L -- true --> N[Permission granted]

    K -- No --> N

    N --> O{Is user a GUEST?}
    O -- Yes --> P{Is user the assignee\nof this task?}
    P -- No --> Q[403 Forbidden\nGuests only see assigned tasks]
    P -- Yes --> R[Allow scoped action]
    O -- No --> R

    R --> S[Execute handler\nDB query via Prisma]
    S --> T[Return JSON response]

    subgraph "Permission Matrix (rbac.ts)"
        direction LR
        PM["org:update       → OWNER, ADMIN
org:delete       → OWNER
org:invite       → OWNER, ADMIN
project:create   → OWNER, ADMIN, MEMBER
project:delete   → OWNER
task:create      → OWNER, ADMIN, MEMBER
task:update      → OWNER, ADMIN, MEMBER
task:delete      → OWNER, ADMIN
task:comment     → all roles (Guest: assignee only)
attachment:upload→ OWNER, ADMIN, MEMBER"]
    end
```

---

## 4. Task Lifecycle — Create / Update → Audit → Notify → Realtime

```mermaid
flowchart TD
    A([Client: POST /api/tasks\nor PATCH /api/tasks/:id]) --> B[withAuth\nverify session]
    B --> C[requireMembership\ncheck org access]
    C --> D[Zod schema validation\nsrc/lib/validation.ts]
    D -- Invalid --> E[400 Bad Request]
    D -- Valid --> F{Create or Update?}

    subgraph Create
        F -- Create --> G[prisma.task.create\nstatus=TODO, position, etc.]
        G --> H[logActivity\nTASK_CREATED]
        G --> I{assigneeId set?}
        I -- Yes --> J[notify assignee\nTASK_ASSIGNED]
    end

    subgraph Update
        F -- Update --> K[Fetch existing task]
        K --> L[prisma.task.update\ndiff-aware fields]
        L --> M[logActivity\nTASK_UPDATED]
        L --> N{Status changed?}
        N -- Yes --> O[notify watchers\nTASK_STATUS_CHANGED]
        L --> P{Assignee changed?}
        P -- Yes --> Q[notify new assignee\nTASK_ASSIGNED]
    end

    subgraph "Comment on task"
        R([POST /api/tasks/:id/comments]) --> S[Save Comment row]
        S --> T[extractMentionIds\nparse @userId in body]
        T --> U[notify mentioned users\nTASK_MENTIONED]
        S --> V[notify watchers\nTASK_COMMENTED]
    end

    J --> W[notify function\nsrc/lib/notifications.ts]
    O --> W
    Q --> W
    U --> W
    V --> W

    W --> X[prisma.notification.create\nsave to DB]
    X --> Y["publish to user:{recipientId}\nsrc/lib/realtime.ts EventEmitter"]

    H --> Z["publish to project:{projectId}\ntask event"]
    M --> Z

    Y -- SSE --> AA([Browser: notification bell updates])
    Z -- SSE --> AB([Browser: kanban board updates])

    subgraph "Activity Log (audit trail)"
        H
        M
        AC[logActivity stores:\nactorId, action, taskId, metadata\nappend-only — never updated]
    end
```

---

## 5. Realtime (SSE) Flow

```mermaid
flowchart LR
    subgraph Client
        A["useRealtime hook\nsrc/hooks/use-realtime.ts"]
        B["EventSource\nGET /api/realtime/channel"]
    end

    subgraph Server
        C["GET /api/realtime/[channel]\nroute.ts"]
        D["Auth check\n• project:{id} → must be member\n• task:{id} → must be member\n• user:{id} → must be that user"]
        E["sseStreamFor(channel)\nReadableStream"]
        F["subscribe(channel)\nEventEmitter.on"]
        G["Heartbeat :ping\nevery 25s"]
    end

    subgraph Publishers
        H["Task API\npublish('project:id', taskEvent)"]
        I["Notification service\npublish('user:id', notification)"]
        J["Comment API\npublish('task:id', commentEvent)"]
    end

    subgraph "In-process bus"
        K["EventEmitter\nglobalThis.__pmBus\n(swap → Redis Pub/Sub for multi-node)"]
    end

    A --> B
    B -- "GET with cookie" --> C
    C --> D
    D -- "403" --> B
    D -- "OK" --> E
    E --> F
    F --> K
    G --> E
    H --> K
    I --> K
    J --> K
    K -- "emit event" --> F
    F -- "SSE data: {...}" --> B
    B -- "onmessage" --> A
    A -- "setState / callback" --> L([React component re-renders])
```
