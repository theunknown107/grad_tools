# GradTools architecture

These diagrams describe the code in this repository as it is. They were drawn
from the source, not from the early planning documents (`docs/07_SYSTEM_ARCHITECTURE.md`
is a Phase 1 draft and includes components that were never built, such as an
object store and embeddings). Each component in a diagram has a file or folder
next to it so it can be checked.

## 1. System context

```mermaid
flowchart LR
  student([Student])

  subgraph device["Student's device (untrusted)"]
    web["Web app / Android app<br/>React + Vite, Capacitor<br/><code>apps/web</code>"]
    idb[("IndexedDB<br/>records stay here by default<br/><code>repositories/local/store.ts</code>")]
    ocr["On-device OCR and PDF/Office reading<br/>tesseract.js, pdf.js, officeparser<br/><code>lib/ocr.ts</code>, <code>lib/office-extract.ts</code>"]
    rules["Academic rules<br/>grades, SGPA/CGPA, attendance<br/><code>packages/academic-rules</code>"]
  end

  subgraph server["API service (trusted)"]
    api["Express API<br/><code>services/api</code>"]
    monitor["Notice monitor worker<br/>runs over supplied snapshots<br/><code>services/api/src/monitor</code>"]
    docai["Document-AI fallback router<br/>free-tier, zero-retention providers only<br/><code>services/api/src/documents</code>"]
  end

  refdb[("Reference database<br/>schemes, courses, VTU notices<br/><code>DATABASE_URL</code>")]
  clouddb[("Student cloud database<br/>Supabase Postgres, RLS<br/><code>SUPABASE_DB_URL</code>")]
  clerk["Clerk<br/>sign-in"]
  vtu["VTU websites<br/>(external; linked to, not fetched at runtime)"]
  llm["AI document providers<br/>(external, optional)"]

  student --> web
  web <--> idb
  web --> ocr
  web --> rules
  web -- "reference data (public)" --> api
  web -- "sync, export, delete<br/>(only when signed in)" --> api
  web -- "sign-in" --> clerk
  api -- "verifies session" --> clerk
  api --> refdb
  api --> clouddb
  monitor -. "live fetch: not implemented,<br/>blocked until VTU terms are reviewed" .-x vtu
  monitor --> refdb
  web -. "outbound links only" .-> vtu
  api --> docai
  docai -.-> llm
```

## 2. Where a student's data goes

The app is local-first. Signing in is optional and only adds sync.

```mermaid
sequenceDiagram
  autonumber
  actor S as Student
  participant W as Web app
  participant L as IndexedDB (device)
  participant A as API
  participant C as Cloud DB (Supabase, RLS)

  S->>W: Enter marks, attendance, timetable
  W->>W: Compute SGPA / CGPA / attendance locally (academic-rules)
  W->>L: Save records
  Note over W,L: Without sign-in, nothing leaves the device<br/>except requests for public reference data.

  opt Student signs in (Clerk) and sync runs
    W->>A: POST /api/v1/me/sync with session token
    A->>A: Verify Clerk session, validate payload
    A->>C: Upsert rows scoped to this student
    A-->>W: Sync result
  end

  opt Student exports or deletes account
    W->>A: GET /api/v1/me/export  or  DELETE /api/v1/me
    A->>C: Read all or delete all of this student's rows
  end
```

## 3. VTU notice monitoring and notifications

```mermaid
flowchart TB
  sched["Worker schedule<br/><code>scripts/vtu-monitor.ts</code>, <code>monitor/schedule.ts</code><br/>min 5 min, default 60 min"]
  acquire["Acquire<br/>supplied snapshot only; live fetch refused<br/><code>monitor/acquire.ts</code>"]
  classify["Classify notice<br/><code>monitor/classify.ts</code>"]
  applic["Decide who it applies to<br/><code>monitor/applicability.ts</code>"]
  store[("Reference DB<br/><code>monitor/store.ts</code>")]
  fanout["Fan out to matching students<br/><code>monitor/fanout.ts</code>"]
  inbox[("Per-student inbox<br/><code>monitor/inbox.ts</code>")]
  bell["Doorbell<br/>Postgres LISTEN/NOTIFY<br/><code>monitor/realtime.ts</code>"]
  stream["API stream<br/>GET /api/v1/me/notifications/stream (SSE)<br/><code>routes/me.ts</code>"]
  app["Web app<br/><code>hooks/useSourceNotifications.ts</code>"]

  sched --> acquire --> classify --> store --> applic
  applic -- "every stated constraint matches" --> fanout --> inbox
  inbox --> bell --> stream --> app
  applic -- "audience unresolved" --> held["Listed in the app,<br/>never sent as a notification"]
```

**GradTools does not fetch anything from VTU at runtime.** `acquireLive` is
always refused: every source in the registry has `terms_status = unknown`, a
database CHECK constraint keeps it that way until someone reviews VTU's terms of
use, and no live adapter is implemented behind that gate. The monitor processes
snapshots an operator supplies. Course catalogues, college and branch lists were
bundled from one-time, supervised retrievals.

The monitor runs as a separate worker process. A notification is committed to
the inbox before the doorbell rings, so a dropped connection loses nothing: the
app re-reads the inbox when it reconnects. A notice whose audience cannot be
read is still listed for students to see, but is never pushed to anyone. The app
reads the stream with `fetch` and an auth header rather than `EventSource`,
because `EventSource` cannot send one.

## 4. Document reading (result sheets, timetables)

```mermaid
flowchart LR
  file["File the student picks<br/>image, PDF, DOCX, XLSX, ODT"]
  local["On-device extraction<br/>OCR / text layer / Office parser"]
  engine["Deterministic recognition<br/>course codes, grades, periods"]
  review["Student reviews and confirms<br/>before anything is saved"]
  ai["Read with AI (optional)<br/>signed-in students only<br/>server document-AI router"]

  file --> local --> engine --> review
  file -. "student presses Read with AI" .-> ai
  ai -. "strict-schema source values" .-> engine
```

On-device reading is the default. "Read with AI" is a separate button, shown
only to signed-in students (`features/import/DocumentImport.tsx`). The server
router only uses providers configured as free-tier with zero data retention,
and every reply must pass a strict schema validator. The AI returns source
values only (codes, marks, cells as printed); the same deterministic rules,
catalogue checks and confirmation step then apply as for an on-device reading
(`domain/ai-import.ts`). AI output never decides an academic fact on its own.

## Deployment (current)

| Piece | Runs on | Notes |
| --- | --- | --- |
| Web app | Vercel | Static build of `apps/web` |
| Android app | Capacitor build of the same web app | `apps/web/android` |
| API | Render | Container from `Dockerfile` |
| Reference DB | Postgres (`DATABASE_URL`) | Migrations in `services/api/src/db/migrations` |
| Student cloud DB | Supabase Postgres (`SUPABASE_DB_URL`) | Migrations in `services/api/src/db/supabase`, row-level security |
| Sign-in | Clerk | Optional; the app works signed out |
