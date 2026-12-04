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
    web["Web app<br/>React + Vite<br/><code>apps/web</code>"]
    idb[("IndexedDB<br/>records stay here by default<br/><code>repositories/local/store.ts</code>")]
    ocr["On-device OCR and PDF reading<br/>tesseract.js, pdf.js<br/><code>lib/ocr.ts</code>, <code>lib/pdf-text.ts</code>"]
    rules["Academic rules<br/>grades, SGPA/CGPA, attendance<br/><code>packages/academic-rules</code>"]
  end

  subgraph server["API service (trusted)"]
    api["Express API<br/><code>services/api</code>"]
    monitor["Notice monitor worker<br/>runs over supplied snapshots<br/><code>services/api/src/monitor</code>"]
  end

  refdb[("Reference database<br/>schemes, courses, VTU notices<br/><code>DATABASE_URL</code>")]
  clouddb[("Student cloud database<br/>Supabase Postgres, RLS<br/><code>SUPABASE_DB_URL</code>")]
  auth["Supabase Auth<br/>sign-in (optional)"]
  vtu["VTU websites<br/>(external; linked to, not fetched at runtime)"]

  student --> web
  web <--> idb
  web --> ocr
  web --> rules
  web -- "reference data (public)" --> api
  web -- "sync, export, delete<br/>(only when signed in)" --> api
  web -- "sign-in" --> auth
  api -- "verifies JWT via JWKS<br/><code>auth/session.ts</code>" --> auth
  api --> refdb
  api --> clouddb
  monitor -. "live fetch: not implemented,<br/>blocked until VTU terms are reviewed" .-x vtu
  monitor --> refdb
  web -. "outbound links only" .-> vtu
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

  opt Student signs in (Supabase Auth) and sync runs
    W->>A: POST /api/v1/me/sync with session token
    A->>A: Verify Supabase JWT, validate payload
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
  file["File the student picks<br/>JPEG, PNG, WebP or PDF<br/><code>lib/result-file.ts</code>"]
  local["On-device extraction<br/>OCR / PDF text layer"]
  engine["Deterministic recognition<br/>course codes, grades, periods"]
  review["Student reviews and confirms<br/>before anything is saved"]

  file --> local --> engine --> review
```

Reading happens on the device; the file is not uploaded. Recognised values are
shown to the student for review (`features/import/DocumentImportPanel.tsx`), and
nothing is saved until they confirm.

## Deployment

Hosting is not fixed by this code. `docs/25_DEPLOYMENT_AND_ENVIRONMENTS.md`
compares the options; the pieces are a static build of `apps/web`, the API as a
container from `Dockerfile`, the reference database (`DATABASE_URL`, migrations in
`services/api/src/db/migrations`) and the student cloud database
(`SUPABASE_DB_URL`, migrations in `services/api/src/db/supabase`, row-level
security). Without Supabase configured the app runs signed out and local-only.
