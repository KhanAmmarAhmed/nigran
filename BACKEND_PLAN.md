# Nigraan — Backend Architecture & Implementation Plan

> **Document Status:** Draft awaiting user answers and approval under **M0-03**.  
> **Scope:** Self-hosted backend for Nigraan, reachable only inside a private network (LAN / VPN), preserving existing UI design and classroom behaviour.

---

## 1. Facts vs. Assumptions

Every architectural decision below separates verified repository **Facts** from operational **Assumptions** to be confirmed in **M0-03**.

### Facts (Directly Observed in the Codebase)
1. **Frontend stack:** React 19, TypeScript (`strict: true`), Vite 7, Tailwind CSS v4, custom hash router (`src/App.tsx`: `#/`, `#/teacher`, `#/join`, `#/demo`).
2. **Existing backend:** Working Node.js (`>=22`) `node:http` + `ws` signaling/static server (`server/index.mjs`, `server/app.mjs`) with 14 passing automated security/integration tests (`server/server.test.mjs`).
3. **Existing authentication:** Single shared `TEACHER_PASSWORD` (`timingSafeEqual` + SHA-256) with `HttpOnly; SameSite=Strict` cookie (`nigraan_token`), in-memory `tokens` map (8h TTL), `POST /api/login`, `GET /api/session`, and `POST /api/logout`.
4. **Existing real-time classroom & WebRTC signaling:** WebSocket `/ws` authenticates teachers via upgrade cookie, enforces 1 active room per session, creates 6-char room codes, admits up to `MAX_STUDENTS = 30` consenting students, relays WebRTC SDP/ICE (`cleanSignal`), forwards teacher commands (`message`, `lock`, `link`, `quality`, `kick`), and relays student status (`sharing`, `stopped`, `hidden`, `visible`, `surface`).
5. **Existing WebRTC ICE config:** `GET /api/config` requires a valid teacher cookie or active `?code=`, and `.env` / `.env.example` / `server/index.mjs` default `ICE_SERVERS` to the **public Google STUN server** (`stun:stun.l.google.com:19302`).
6. **Existing mock data:** `src/lib/useDemoRoom.ts` (`DEMO42`, 8 canvas-simulated students) is used solely by `#/demo` (`src/pages/Demo.tsx`).
7. **No file uploads exist:** Neither the frontend nor backend accepts user file uploads (`<input type="file">` does not exist).
8. **Current gaps vs. `TICKETS.md`:** No database, no individual user accounts or Argon2id hashing, no persistent sessions/audit logs, no role hierarchy (`admin` vs `teacher`), no TOTP MFA, no CSRF token header for state-changing HTTP routes, no Docker Compose / reverse proxy / internal HTTPS CA automation, and no ESLint or frontend test runner.

### Assumptions (To Confirm in M0-03)
1. **Multi-user accounts:** Multiple teachers and at least one administrator will use Nigraan, replacing the single shared `TEACHER_PASSWORD` with individual accounts (`admin`, `teacher` roles).
2. **No student accounts:** Students continue joining classrooms frictionlessly using a 6-character room code, display name, and explicit consent checkbox (no pre-provisioned student passwords).
3. **Server OS & deployment:** Host is **Windows Server** (version to be confirmed). **Docker and Docker Compose are NOT available** — deployment uses native PostgreSQL for Windows, native Node.js backend service, Caddy for Windows reverse proxy, Windows Defender Firewall, and PowerShell management scripts.
4. **Network & internet:** Library has internet access and uses 50–100 Chromebooks, but Nigraan must remain reachable **only from the library network**, allowing only required outbound connections (none if optional Google features are disabled; Google API endpoints only if enabled).
5. **Chrome Education Upgrade:** Enrollment is **NOT confirmed** — Google Admin features must be strictly optional so screen monitoring works completely without them.
6. **Directory integration:** Local accounts (Argon2id + TOTP MFA for admins) are used unless Active Directory / LDAP is requested later.
7. **Demo route policy:** `#/demo` remains available as a simulated demo route, while all live routes use real backend state.
8. **File uploads:** `M4-UP` (secure file uploads) is not needed because the frontend has no upload feature.

---

## 2. Backend Features Inventory

| Feature | Frontend Touchpoint | Current State | Target Backend Capability |
|---|---|---|---|
| **Teacher Auth & Sessions** | `src/pages/Teacher.tsx` (`POST /api/login`, `GET /api/session`, `POST /api/logout`) | Shared env password; in-memory token map | Individual users (Argon2id), DB-backed revocable sessions (`HttpOnly`, `Secure`, `SameSite=Strict`), CSRF protection, rate limit + lockout |
| **Admin User Management & MFA** | *(New backend/admin capability per M3-01, M3-05, M3-06)* | Not implemented | CLI bootstrap for first admin; admin APIs to create/disable users, reset passwords (revoking old sessions), TOTP MFA required for admins |
| **Classroom Room Lifecycle** | `src/lib/useTeacherRoom.ts`, `src/components/Dashboard.tsx` | In-memory `rooms` map; 6-char code; closes on teacher WS disconnect | Persistent `rooms` metadata + ownership in PostgreSQL; live WebSocket connection registry in memory; single active room policy |
| **Student Join & Consent** | `src/pages/Student.tsx` (`#/join`) | Ephemeral WS `join` with `code`, `name`, `consent === true`, max 30 students | Same frictionless room-code join + server-enforced consent, room capacity, rate limiting, and audit event |
| **WebRTC Signaling & ICE Config** | `src/lib/rtc.ts`, `useTeacherRoom.ts`, `Student.tsx` | `GET /api/config` + `/ws` `signal` relay | Same auth/code-gated `/api/config`, private-network STUN/TURN (`[]` or self-hosted `coturn` ephemeral creds), strict `cleanSignal` |
| **Classroom Commands & Telemetry** | `Dashboard.tsx`, `ScreenCard.tsx`, `Student.tsx` | `/ws` `command` (`message`, `lock`, `link`, `quality`), `kick`, `status` | Same real-time WebSocket relay with server-side ownership/role checks and strict input validation |
| **Security & Activity Audit Log** | Server security events | Structured `console.warn` JSON only | Persistent `audit_logs` table in PostgreSQL for logins, lockouts, user/role changes, room lifecycle, kicks, and config access (zero secrets logged) |
| **Static Hosting, Headers & Health** | `dist/` SPA, `GET /api/health` | `server/app.mjs` serves `dist/` without caching/compression | Caddy for Windows reverse proxy with internal HTTPS CA, security headers/CSP, asset caching, compression, and `/api/health` (app + DB check) |
| **Demo Classroom** | `src/pages/Demo.tsx`, `src/lib/useDemoRoom.ts` | Client-only mock canvas streams | Keep isolated to `#/demo` (or toggleable); zero mock data in `#/teacher` or `#/join` |

---

## 3. Architecture Comparison & Recommendation

Per the project note, this project **already has a working backend** (`server/app.mjs` + `server/index.mjs`) handling cookie-based auth, WebSocket signaling, room ownership, WebRTC candidate validation, rate limits, and 14 passing tests.

### Option A: Extend Existing Node + `ws` Server in TypeScript *(Recommended — Lower Risk)*
Refactor and extend the existing `node:http` + `ws` architecture into clean TypeScript modules (`backend/src/`), adding PostgreSQL (e.g., `pg` + `drizzle-orm` or `kysely` with SQL migrations), `argon2`, TOTP (`otplib` / `oslo`), strict schema validation (`zod`), and Docker Compose + Caddy/Nginx.

### Option B: Rewrite from Scratch in NestJS
Create a brand-new NestJS application using `@nestjs/common`, `@nestjs/core`, `@nestjs/platform-express` (or Fastify), `@nestjs/websockets`, `@nestjs/platform-ws`, TypeORM/Prisma, and migrate all existing HTTP, cookie-upgrade WebSocket, rate-limiting, and signaling logic into NestJS modules/guards/gateways.

### Side-by-Side Comparison

| Criterion | Option A: Extend Existing Node + `ws` (TypeScript) | Option B: Rewrite in NestJS |
|---|---|---|
| **Risk to working WebRTC & WS signaling** | **Low.** Keeps the proven `ws` `noServer` upgrade + `HttpOnly` cookie parsing, heartbeat, and signaling state machine intact. | **High.** Requires re-implementing WS upgrade cookie auth, custom `WsAdapter` edge cases, rate limiting, and signaling flows from scratch. |
| **Complexity vs. app size** | **Right-sized.** App has ~7 HTTP routes and 1 WebSocket hub; lean modules stay under ~1,500 LOC and are easy to audit. | **Heavy boilerplate.** Modules, DI containers, decorators, pipes, and RxJS add significant indirection for a focused classroom monitor. |
| **Meets `TICKETS.md` security & DB goals** | **Yes.** Supports TypeScript, ESLint, Vitest/Node test, PostgreSQL with migrator/app roles, Argon2id, sessions, CSRF, RBAC, TOTP MFA, audit logs, Docker + Caddy/Nginx. | **Yes.** Same capabilities, with framework conventions built in. |
| **Performance & footprint** | Minimal memory/startup overhead; ideal for school/library hardware. | Higher memory footprint and build/startup time. |
| **UI & API preservation** | Zero disruption to `/api/*` and `/ws` contracts used by existing React frontend. | Requires careful adapter parity to avoid breaking existing frontend contracts. |

**Recommendation:** **Option A (Extend existing Node + `ws` in TypeScript)** is clearly the lower-risk, better-fitting choice for Nigraan. It preserves the working WebRTC/WebSocket core while cleanly adding PostgreSQL, Argon2id auth, RBAC, TOTP MFA, audit logs, and Docker/Caddy deployment.  
*(Note: `TICKETS.md` lists NestJS as the default stack when no backend exists, and instructs: "If another stack fits this project better, explain and ask." In **M0-03**, we will ask you to confirm **Option A** vs. **Option B** before writing backend code in `M1-01`.)*

---

## 4. Private Network & STUN/TURN Strategy (Public Google STUN Issue)

### Fact: Why `stun:stun.l.google.com:19302` Is a Problem
Currently, `.env`, `.env.example`, and `server/index.mjs` default `ICE_SERVERS` to `[{"urls":"stun:stun.l.google.com:19302"}]`. On a private LAN/VPN:
1. **No internet / blocked UDP 19302:** `RTCPeerConnection` waits for STUN timeouts before completing ICE gathering, slowing student-to-teacher video startup or failing in restricted browsers.
2. **Metadata leakage:** If outbound internet happens to be open on some devices, WebRTC sends STUN binding requests to Google's servers, violating private-network isolation.

### Recommended Private-Network ICE Configuration
1. **Remove Google STUN from production defaults** (`ICE_SERVERS=[]` by default in `.env.example` for private-network mode).
2. **Case 1 — Flat LAN or routed VPN (no NAT blocking direct peer UDP):**
   - Set `ICE_SERVERS=[]`. Host ICE candidates connect teacher and student browsers directly over the local subnet/VPN with **zero external dependencies**.
3. **Case 2 — Segmented VLANs, client isolation, or strict NAT across subnets:**
   - Run a self-hosted **`coturn`** container/service on the private server (exposed only on the LAN/VPN IP) using `use-auth-secret` (time-limited HMAC credentials).
   - The backend generates short-lived per-session TURN credentials dynamically inside `GET /api/config` (never static passwords in `.env` or client JS).

---

## 5. Proposed Database Schema (PostgreSQL)

Two separate PostgreSQL roles (`M2-01`):
- `nigraan_migrator`: Owns schema and runs migrations only (never used by the running app).
- `nigraan_app`: `SELECT, INSERT, UPDATE, DELETE` only (cannot `ALTER`, `DROP`, or `CREATE` tables).

### Tables

1. **`users`**
   - `id` `uuid PRIMARY KEY DEFAULT gen_random_uuid()`
   - `username` `varchar(64) NOT NULL UNIQUE` (normalized lowercase, `CHECK (char_length(trim(username)) >= 3)`)
   - `display_name` `varchar(80) NOT NULL`
   - `role` `varchar(16) NOT NULL CHECK (role IN ('admin', 'teacher'))`
   - `password_hash` `text NOT NULL` (Argon2id)
   - `totp_secret_enc` `text NULL` (AES-256-GCM encrypted using server key; required when `totp_enabled = true`)
   - `totp_enabled` `boolean NOT NULL DEFAULT false`
   - `is_active` `boolean NOT NULL DEFAULT true`
   - `failed_login_count` `integer NOT NULL DEFAULT 0`
   - `locked_until` `timestamptz NULL`
   - `password_changed_at` `timestamptz NOT NULL DEFAULT now()`
   - `created_at` `timestamptz NOT NULL DEFAULT now()`
   - `updated_at` `timestamptz NOT NULL DEFAULT now()`
   - *Indexes:* `UNIQUE (lower(username))`, `INDEX idx_users_role (role)`

2. **`sessions`**
   - `id` `uuid PRIMARY KEY DEFAULT gen_random_uuid()`
   - `token_hash` `bytea NOT NULL UNIQUE` (SHA-256 of 32-byte random cookie secret; raw token never stored in DB)
   - `user_id` `uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE`
   - `mfa_verified` `boolean NOT NULL DEFAULT false`
   - `csrf_secret` `varchar(64) NOT NULL` (bound to session for double-submit / synchronizer CSRF checks)
   - `ip_address` `inet NULL`
   - `user_agent` `varchar(256) NULL`
   - `expires_at` `timestamptz NOT NULL`
   - `revoked_at` `timestamptz NULL`
   - `created_at` `timestamptz NOT NULL DEFAULT now()`
   - `last_seen_at` `timestamptz NOT NULL DEFAULT now()`
   - *Indexes:* `INDEX idx_sessions_user_active (user_id) WHERE revoked_at IS NULL`, `INDEX idx_sessions_expires (expires_at)`

3. **`rooms`** *(metadata & ownership record; active WebSocket sockets and WebRTC streams remain ephemeral in memory)*
   - `id` `uuid PRIMARY KEY DEFAULT gen_random_uuid()`
   - `code` `char(6) NOT NULL`
   - `teacher_id` `uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT`
   - `status` `varchar(16) NOT NULL CHECK (status IN ('active', 'closed'))`
   - `max_students` `integer NOT NULL DEFAULT 30 CHECK (max_students BETWEEN 1 AND 100)`
   - `created_at` `timestamptz NOT NULL DEFAULT now()`
   - `closed_at` `timestamptz NULL`
   - *Indexes:* `UNIQUE (code) WHERE status = 'active'`, `INDEX idx_rooms_teacher_active (teacher_id) WHERE status = 'active'`

4. **`audit_logs`** *(append-only; `nigraan_app` granted `INSERT, SELECT` only)*
   - `id` `bigserial PRIMARY KEY`
   - `actor_user_id` `uuid NULL REFERENCES users(id) ON DELETE SET NULL`
   - `event_type` `varchar(64) NOT NULL` (e.g., `login_success`, `login_failed`, `account_locked`, `logout`, `mfa_enabled`, `user_created`, `password_reset`, `room_created`, `room_closed`, `student_joined`, `student_kicked`, `forbidden_action`)
   - `target_type` `varchar(32) NULL`
   - `target_id` `varchar(64) NULL`
   - `ip_address` `inet NULL`
   - `outcome` `varchar(16) NOT NULL CHECK (outcome IN ('success', 'denied', 'error'))`
   - `metadata` `jsonb NOT NULL DEFAULT '{}'::jsonb` (never stores passwords, tokens, TOTP secrets, or screen content)
   - `created_at` `timestamptz NOT NULL DEFAULT now()`
   - *Indexes:* `INDEX idx_audit_created (created_at DESC)`, `INDEX idx_audit_actor (actor_user_id, created_at DESC)`, `INDEX idx_audit_event (event_type, created_at DESC)`

---

## 6. API Endpoints & WebSocket Contract

All HTTP endpoints validate strict JSON schemas (rejecting unknown fields), use `HttpOnly; Secure; SameSite=Strict` cookies, and require `Origin` + CSRF token checks on state-changing requests (`POST`, `PATCH`, `DELETE`).

### HTTP Endpoints

| Method & Path | Auth / Role | Purpose | Notes |
|---|---|---|---|
| `GET /api/health` | Public | Liveness & DB readiness check (`{ ok: true }`) | Exposes no version/stack/internal errors |
| `POST /api/login` | Public (rate-limited) | Username + password login (and TOTP code when required) | Rotates session cookie; temporary account lockout after repeated failures |
| `POST /api/logout` | Authenticated | Revokes current DB session & closes active room owned by session | Clears session cookie |
| `GET /api/session` | Authenticated | Returns `{ authenticated, user: { id, username, displayName, role, mfaVerified }, csrfToken }` | Returns `401` if unauthenticated or MFA pending |
| `POST /api/mfa/setup` | Authenticated (Admin/Teacher) | Generates TOTP secret + QR `otpauth://` URI for enrollment | Required before Admin actions succeed |
| `POST /api/mfa/verify` | Authenticated | Verifies 6-digit TOTP code to enable MFA or complete admin login | Rate-limited |
| `GET /api/config` | Authenticated Teacher/Admin OR valid `?code=` | Returns `{ iceServers }` (with ephemeral TURN creds if configured) | Invalid `?code=` rate-limited by IP |
| `GET /api/users` | Admin only | Paginated list of user accounts (no hashes/secrets) | Supports `?page=&limit=` |
| `POST /api/users` | Admin only | Create teacher or admin account | Enforces strong password policy; Argon2id hash |
| `PATCH /api/users/:id` | Admin only | Update active status, role, or reset password | Password change/reset revokes all target user's sessions |
| `POST /api/users/me/password` | Authenticated (Admin/Teacher) | Change own password (requires current password) | Revokes other active sessions |
| `GET /api/audit-logs` | Admin only | Paginated audit trail (`?page=&limit=&eventType=`) | Read-only |

*(Note: Existing frontend routes `/api/login`, `/api/logout`, `/api/session`, `/api/config`, `/api/health` keep their paths; `Teacher.tsx` UI adds username/MFA fields only if multi-user/MFA is confirmed in M0-03, or keeps minimal compatible flow per user approval.)*

### WebSocket `/ws` Messages (Preserved)
- **Upgrade:** Validates `Origin`, per-IP connection limit, and session cookie (if present).
- **Teacher (`role === "teacher"`):**
  - Inbound: `create-room`, `signal` (`to`, `data`), `command` (`to`, `command` [`message` | `lock` | `link` | `quality`]), `kick` (`to`)
  - Outbound: `room-created`, `student-joined`, `student-left`, `signal`, `status`, `error`
- **Student (`role === "student"`):**
  - Inbound: `join` (`code`, `name`, `consent === true`), `signal` (`data`), `status` (`sharing` | `stopped` | `hidden` | `visible`, `surface`)
  - Outbound: `joined`, `signal`, `command`, `room-closed`, `error`

---

## 7. Role-Permission Matrix (Deny by Default)

| Action / Resource | Unauthenticated | Student (in room) | Teacher | Admin |
|---|---|---|---|---|
| `GET /api/health` | Allow | Allow | Allow | Allow |
| `POST /api/login` / `POST /api/logout` | Allow (login) | Allow (login) | Allow | Allow |
| `GET /api/config` (no `?code=`) | **Deny (401)** | **Deny (401)** | Allow | Allow |
| `GET /api/config?code=<valid>` | Allow (rate-limited) | Allow (rate-limited) | Allow | Allow |
| Join room via `/ws` (`join` + consent) | Allow (rate-limited) | Allow (once) | N/A | N/A |
| Create room via `/ws` (`create-room`) | **Deny** | **Deny** | Allow (max 1 active) | Allow (max 1 active) |
| Send `command` / `kick` to student | **Deny** | **Deny** | **Own room's students only** | **Own room's students only** |
| View/manage users (`/api/users*`) | **Deny (401)** | **Deny (401/403)** | **Deny (403)** | Allow (with MFA) |
| View audit logs (`/api/audit-logs`) | **Deny (401)** | **Deny (401/403)** | **Deny (403)** | Allow (with MFA) |
| Change own password | **Deny (401)** | **Deny (401)** | Allow | Allow (with MFA) |

---

## 8. Threat Model & Mitigations (LAN / VPN Deployment)

| Threat | Impact | Mitigation |
|---|---|---|
| **Password guessing / brute force on LAN** | Unauthorized classroom monitoring or admin takeover | Argon2id password hashing, per-IP + per-username rate limiting, temporary account lockout, TOTP MFA required for admins, CLI-only first admin bootstrap (no default password). |
| **CSRF / Cross-Site WebSocket Hijacking** | Malicious webpage on another tab triggers room/user changes | `SameSite=Strict` `HttpOnly` cookies, strict `Origin` check against `ALLOWED_ORIGIN`, and per-session CSRF token header on state-changing HTTP requests. |
| **Session theft via XSS or shared PC** | Persistent impersonation of teacher/admin | `HttpOnly` + `Secure` cookies (zero `localStorage`/`sessionStorage` tokens), strict CSP (`default-src 'self'`, `object-src 'none'`), server-side session expiration & logout revocation, password change revokes all sessions. |
| **Cross-room interference / privilege escalation** | One teacher spying on/commanding another room, or student sending commands | Deny-by-default RBAC middleware + explicit server-side check that `room.teacherId === user.id` and `target` belongs to `ws.room`. |
| **Malicious links or oversized WebRTC/WS payloads** | Phishing (`javascript:`/`data:` URLs) or memory DoS | Strict `http:`/`https:` URL validation (no embedded credentials) server + client side, unknown JSON fields rejected, 64 KiB WS payload limit, `cleanSignal` candidate whitelisting, per-IP & per-socket rate limits. |
| **Docker bypassing UFW / direct DB/backend exposure** | LAN devices hitting PostgreSQL (`5432`) or backend port directly, bypassing proxy & `TRUST_PROXY` | PostgreSQL bound strictly to `127.0.0.1:5432`; Node backend bound strictly to `127.0.0.1:8787`; Caddy binds `:443` and Windows Defender Firewall allows inbound `443` **only** from the library LAN subnet while blocking direct DB/backend ports. |
| **Plaintext/untrusted TLS on LAN** | `getDisplayMedia()` fails (requires HTTPS) or MITM on school Wi-Fi | Internal CA issuing TLS certs for the local hostname/IP installed on client devices (`M1-04`), HSTS enabled over HTTPS. |
| **Internet failure / Google STUN leak** | WebRTC connection hangs or leaks IPs externally | Remove public Google STUN default; use `ICE_SERVERS=[]` on flat LAN or self-hosted `coturn` with ephemeral HMAC credentials. |
| **Data loss / ransomware on host server** | Loss of user accounts and audit logs | Automated encrypted `pg_dump` backups to a separate drive/machine with tested restore (`M6-04`). |

---

## 9. Proposed Backend Folder Structure (Option A — Recommended)

```text
nigraan/
├── proxy/
│   └── Caddyfile                 # Caddy for Windows: internal CA HTTPS, headers, SPA + /api + /ws proxy
├── scripts/
│   └── windows/                  # PowerShell scripts (shown before running on server)
│       ├── install.ps1           # Services, low-privilege accounts, firewall rules
│       ├── update.ps1            # Build, migrate, restart services
│       ├── rollback.ps1          # Restore previous release
│       ├── backup.ps1            # Encrypted pg_dump backup to separate drive/machine
│       └── restore.ps1           # Decrypt & restore pg_dump + verify
├── backend/                      # Compiled TypeScript backend (evolves server/*.mjs cleanly)
│   ├── package.json              # Or unified root scripts with tsconfig.backend.json
│   ├── tsconfig.json
│   ├── src/
│   │   ├── main.ts               # Bootstrap, env validation, graceful shutdown
│   │   ├── config/
│   │   │   └── env.ts            # Strict startup env validation (fails fast if missing/invalid)
│   │   ├── db/
│   │   │   ├── pool.ts           # PostgreSQL pool (app user)
│   │   │   ├── migrate.ts        # Migration runner (migrator user)
│   │   │   └── migrations/       # Versioned SQL migrations (001_init.sql, ...)
│   │   ├── auth/
│   │   │   ├── password.ts       # Argon2id hash/verify
│   │   │   ├── session.ts        # DB session create/rotate/validate/revoke + cookies
│   │   │   ├── csrf.ts           # Origin + CSRF validation
│   │   │   ├── totp.ts           # TOTP MFA setup/verification + AES-256-GCM secret encryption
│   │   │   └── rateLimit.ts      # Login/join rate limits + temporary lockout
│   │   ├── users/
│   │   │   ├── users.service.ts  # User CRUD, password reset (revokes sessions)
│   │   │   └── cli-admin.ts      # One-time CLI to create first admin user
│   │   ├── rooms/
│   │   │   ├── ws.gateway.ts     # WebSocket signaling, room registry, command/status validation
│   │   │   └── ice.service.ts    # Private-network STUN/TURN (ephemeral coturn HMAC or [])
│   │   ├── audit/
│   │   │   └── audit.service.ts  # Append-only audit log writer & paginated query
│   │   ├── http/
│   │   │   ├── router.ts         # Central error handler, strict JSON validation, health & API routes
│   │   │   └── security.ts       # Security headers & CSP
│   │   └── test/                 # Integration & security tests (auth, RBAC, CSRF, WS, DB)
└── src/                          # Existing React + Vite frontend (untouched until M5)
```

*(If **Option B: NestJS** is preferred in M0-03, the same domain boundaries map directly to NestJS `AuthModule`, `UsersModule`, `RoomsModule` + `WsGateway`, `AuditModule`, and `DatabaseModule` under `backend/src/`.)*

---

## 10. M0-03 Recorded Answers & Library Chromebook Requirements

**Updated Date:** 2026-12-06  
**Status:** `BACKEND_PLAN.md` approved (`Option A`: Extend existing Node + `ws` in TypeScript + PostgreSQL on native Windows Server).

### Confirmed User Answers
- **Deployment OS:** **Windows Server** (no Docker / Docker Compose). Native PostgreSQL for Windows (`localhost` only, separate `migrator` and `app` users), Node backend and Caddy running as auto-restarting low-privilege Windows services, Windows Defender Firewall allowing only HTTPS from the library subnet, and PowerShell scripts (`install`, `update`, `rollback`, `backup`, `restore`) shown before execution on the server.
- **Scale & Library Context:** **50 to 100 Chromebooks** in a library with internet access, while Nigraan remains reachable **only from the library network** with minimal outbound access.
- **Chrome Education Upgrade:** **Not confirmed** — all Google Admin features must be strictly optional so screen monitoring works completely without them.
- **Scaling & UI (approved for M5):**
  - Paginated Teacher `Dashboard` for desktop/large screens.
  - Wall view: **1–2 fps**; focused student: **15 fps**; stop or throttle streams for students off the visible page.
  - Collective control buttons matching existing design, showing only actions that really work, with confirmation before bulk actions.
  - Simulated load tests at **50 and 100 students** measuring server + teacher-browser CPU, memory, and bandwidth (separated clearly from real Chromebook tests). If P2P WebRTC cannot sustain 50–100, evaluate a Windows-compatible SFU (e.g., LiveKit native Windows binary or Go-based Pion SFU) and ask before changing architecture.

### Official Google ChromeOS Admin SDK Verification (2026-12-06)
Checked current official Google documentation for `customer.devices.chromeos.issueCommand` (`POST https://admin.googleapis.com/admin/directory/v1/customer/{customerId}/devices/chromeos/{deviceId}:issueCommand`):

| Item | Verified Official Support |
|---|---|
| **Required License & Scope** | Managed ChromeOS devices (**Chrome Education Upgrade** / Chrome Enterprise Upgrade) + OAuth scope `https://www.googleapis.com/auth/admin.directory.device.chromeos`. |
| **`REBOOT`** | **Supported.** Works on Kiosk, Managed Guest Sessions, and regular user devices (ChromeOS 113+). Optional payload `{"user_session_delay_seconds": 0..300}` (`0` = immediate). |
| **`SET_VOLUME`** | **Supported with restriction.** Works **ONLY** on **Kiosk** and **Managed Guest Session** devices (does **not** work on regular signed-in user sessions). Required payload `{"volume": 0..100}` (`0` mutes). |
| **`DEVICE_START_CRD_SESSION` / `FETCH_CRD_AVAILABILITY_INFO`** | **Supported** for Chrome Remote Desktop admin assistance (with remote support policy enabled). |
| **`WIPE_USERS` / `REMOTE_POWERWASH`** | **Prohibited by project policy** — will **never** be implemented or invoked. |
| **Remote `LOGOUT` / Remote `SLEEP`** | **NOT SUPPORTED.** Google Admin SDK `issueCommand` has no remote `LOGOUT` or `SLEEP` command. |

#### Proposed Alternatives for Unsupported Actions (Pending User Decision)
1. **Instead of OS `logout`:**
   - **Works on all Chromebooks (no license needed):** Nigraan **End session / Kick all** (immediately closes the Nigraan room session on all student tabs).
   - **If Chrome Education Upgrade is present:** Optional **`REBOOT`** (`user_session_delay_seconds` configurable, e.g., `0` or `60`) to restart devices and end signed-in sessions, plus Admin Console **Idle / Ephemeral / Force-relaunch** session policies.
2. **Instead of OS `sleep`:**
   - **Works on all Chromebooks (no license needed):** Nigraan **Lock all** (Focus Lock dark screen overlay) + ChromeOS Admin Console **Power management idle sleep** policies.
3. **For `mute`:**
   - **If library Chromebooks use Managed Guest Sessions or Kiosk mode + Chrome Education Upgrade:** Optional Admin SDK **`SET_VOLUME` (`volume: 0`)**.
   - **If students sign in with individual accounts:** A **force-installed Managed Chrome Extension** (via Google Admin Console) calling `chrome.tabs.update(tabId, { muted: true })` to mute browser audio across tabs.
   - **Without Chrome Education Upgrade:** Do not show fake OS `mute` / `logout` / `sleep` buttons—show only actions that actually work (`Lock all`, `End session / Kick all`, `Message all`, `Send link`).

#### How to Make Chromebooks Trust the Internal HTTPS Certificate
1. **Managed Chromebooks (Google Admin Console — recommended for 50–100 devices):**
   - Sign in as admin -> **Devices > Networks > Certificates** -> select library Organizational Unit (OU) -> **Add Certificate** -> upload the internal Root CA in **PEM** format (single cert) -> enable for SSL/TLS (Chrome Root Store / Network CA) -> **Save**. Policy pushes automatically to enrolled Chromebooks (`chrome://settings/privacy` or certificate manager to verify).
2. **Unmanaged Chromebooks (manual per device):**
   - Open `chrome://certificate-manager` (or ChromeOS Settings -> Privacy and security -> Security -> Manage certificates -> **Authorities** -> **Import**), select the internal Root CA `.pem`/`.crt`, and enable **"Trust this certificate for identifying websites"**.

