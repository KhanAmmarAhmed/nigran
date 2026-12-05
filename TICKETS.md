# Backend Build Tickets

Self-hosted backend, reachable only inside a private network (LAN / VPN).

## Rules for the AI agent (apply to every ticket)
- Default stack: Node.js LTS, TypeScript (extending existing Node + `ws` server per approved `BACKEND_PLAN.md`), PostgreSQL for Windows (`localhost` only), migration-based SQL/ORM, native Windows services (Node + Caddy), Windows Defender Firewall, and PowerShell ops scripts. (No Docker / Docker Compose.)
- Do not change the existing UI design or behaviour.
- No placeholders, fake implementations or secrets in code or git.
- Never delete files or data without asking.
- Explain results in simple language.

### AUTO MODE LOOP
1. Re-read `TICKETS.md` before every ticket.
2. Resume any `IN PROGRESS` ticket. Otherwise pick the first `TODO` ticket, in priority and dependency order, whose dependencies are all `DONE`. Skip `TEMPLATE` rows.
3. Never redo a `DONE` ticket. Reopen it only if a test shows it is broken, and record why.
4. Mark the ticket `IN PROGRESS` and implement only that ticket.
5. Test it:
   - Check every "Done when" condition
   - Add tests for new behaviour, including invalid and unauthorized cases
   - Run typecheck, build, all tests and lint (once configured)
   - For planning or documentation tickets, verify each required item is present
6. If anything fails, find the root cause and fix it, up to 3 attempts. Never delete, skip or weaken a test to make it pass.
7. Mark `DONE` only when all checks pass. If something cannot be verified, mark it `BLOCKED` and explain.
8. Under the `Execution log` section below, record the ticket ID, date, changed files, commands run, results and unverified items.
9. If the project uses Git, make a local commit for the ticket. Do not push. Never commit secrets.
10. Continue to the next ticket without asking the user.

### STOP AND ASK THE USER ONLY WHEN
- `BACKEND_PLAN.md` is ready and needs answers and approval (`M0-03`)
- A ticket is still failing after 3 attempts
- An action would delete files or data, or run a destructive command
- A password, key, server detail or business decision is needed
- A change would alter the existing UI, behaviour or approved architecture
- A package install or system change needs permission
- No unblocked tickets remain

Priority: P0 = must have first, P1 = required before launch, P2 = later.

---

## M0: Discovery and planning (no code)

| ID | Ticket | Priority | Depends on | Done when | Status |
|---|---|---|---|---|---|
| M0-01 | Analyze the whole frontend and AUDIT_REPORT.md if present | P0 | - | Every page, form, button, mock data source and external service is listed with file paths | DONE |
| M0-02 | Create BACKEND_PLAN.md: features, architecture, database schema, API endpoints, role-permission matrix, threats, folder structure | P0 | M0-01 | Facts and assumptions are marked separately | DONE |
| M0-03 | Ask about users, roles, server OS, Active Directory, remote access, internet availability | P0 | M0-02 | Answers are recorded and the plan is approved | DONE |
| M0-04 | Add one ticket per project feature under M4 and M5 | P0 | M0-03 | Every backend feature has an API ticket and an integration ticket | DONE |

## M1: Project setup and network

| ID | Ticket | Priority | Depends on | Done when | Status |
|---|---|---|---|---|---|
| M1-01 | Backend project, folder structure, lint, test runner | P0 | M0-04 | Build and sample test pass | IN PROGRESS |
| M1-02 | Environment config with validation and .env.example | P0 | M1-01 | App refuses to start if a required value is missing | TODO |
| M1-03 | Native Windows deployment: Caddyfile, Windows service configs (auto-start, restart, low-privilege), Windows Defender Firewall rules & PowerShell install/update/rollback scripts | P0 | M1-02 | Scripts & Caddyfile ready; backend/DB bound to localhost; firewall allows HTTPS only from library LAN | TODO |
| M1-04 | HTTPS with internal CA, frontend and API on the same origin, plus Chromebook CA trust guide | P0 | M1-03 | A Chromebook/client device opens the app without certificate warnings | TODO |
| M1-05 | Central error handling, request validation, safe logging, health check | P0 | M1-01 | Unknown fields are rejected; errors expose no internals | TODO |

## M2: Database

| ID | Ticket | Priority | Depends on | Done when | Status |
|---|---|---|---|---|---|
| M2-01 | PostgreSQL for Windows (localhost only) with separate migration and app users | P0 | M1-03 | App user cannot change the schema; DB listens on 127.0.0.1 only | TODO |
| M2-02 | Schema and migrations with constraints and indexes | P0 | M2-01 | Migrations run cleanly on an empty database | TODO |
| M2-03 | Seed data for development only | P1 | M2-02 | Seeding is blocked in production | TODO |

## M3: Authentication and authorization

| ID | Ticket | Priority | Depends on | Done when | Status |
|---|---|---|---|---|---|
| M3-01 | Users, Argon2id hashing, one-time CLI to create first admin | P0 | M2-02 | No default password or public signup exists | TODO |
| M3-02 | Login, logout, server-side sessions in HttpOnly Secure SameSite cookies | P0 | M3-01 | Sessions rotate at login, expire and can be revoked | TODO |
| M3-03 | CSRF protection, login rate limit, temporary lockout | P0 | M3-02 | Tests prove forged and repeated requests are blocked | TODO |
| M3-04 | Roles, permissions and record ownership checks, deny by default | P0 | M3-02 | Tests prove each role is blocked from forbidden actions | TODO |
| M3-05 | User management and password change/reset by admin | P1 | M3-04 | Password change revokes old sessions | TODO |
| M3-06 | TOTP MFA, required for admins | P1 | M3-02 | Admin cannot log in without the second factor | TODO |

## M4: Feature APIs

| ID | Ticket | Priority | Depends on | Done when | Status |
|---|---|---|---|---|---|
| M4-00 | Template, copy per feature: endpoints, validation, permissions, pagination, audit entry, tests | P0 | M3-04 | Success, invalid input, unauthorized and not-found tests pass | TEMPLATE |
| M4-01 | Classroom room lifecycle API & WebSocket signaling (DB room ownership, up to 100 students, validation, audit entry, tests) | P0 | M3-04 | Room create/join/close, capacity, ownership, and invalid/unauthorized tests pass | TODO |
| M4-02 | Student status & teacher command/kick signaling (`message`, `lock`, `link`, `quality`, `kick`, collective actions, audit entry, tests) | P0 | M4-01 | Validation, cross-room isolation, student-denied, and audit tests pass | TODO |
| M4-03 | Private-network WebRTC ICE config endpoint (`GET /api/config`, `[]` or self-hosted `coturn`, no public Google STUN default, rate limit, tests) | P0 | M3-04 | Teacher auth and valid-code access succeed; unauthenticated and invalid-code fail | TODO |
| M4-04 | Admin user management & password change/reset APIs (`GET/POST/PATCH /api/users*`, pagination, audit entry, tests) | P1 | M3-05 | Pagination, role enforcement, session revocation on password reset, and validation tests pass | TODO |
| M4-05 | TOTP MFA setup & verification APIs (`POST /api/mfa/setup`, `POST /api/mfa/verify`, audit entry, tests) | P1 | M3-06 | Valid TOTP succeeds; invalid code, unauthenticated, and bypass attempts fail | TODO |
| M4-06 | Audit logs query API (`GET /api/audit-logs`, admin-only, pagination & filters, tests) | P1 | M3-04 | Pagination works; teacher/unauthenticated requests return 401/403; no secrets exposed | TODO |
| M4-07 | Optional Google Admin SDK ChromeOS controls (`REBOOT`, `SET_VOLUME` for Kiosk/Managed Guest only; never `WIPE_USERS`/`REMOTE_POWERWASH`; minimum scopes; creds outside repo; audit entry, tests) | P1 | M4-02 | Monitoring works without Google config; enabled actions enforce role, scope, and audit tests | TODO |
| M4-UP | Secure file uploads, only if the frontend needs them | P1 | M3-04 | Type and size are checked; files are stored outside the web root | TODO |

## M5: Frontend integration

| ID | Ticket | Priority | Depends on | Done when | Status |
|---|---|---|---|---|---|
| M5-01 | Central API client with error, 401 and 403 handling | P0 | M1-05 | All requests go through one client | TODO |
| M5-02 | Login, logout, protected routes | P0 | M3-04, M5-01 | No token is kept in localStorage | TODO |
| M5-00 | Template, copy per feature: replace mock data, add loading, empty and error states | P0 | Matching M4 ticket, M5-02 | Feature works end to end with real data | TEMPLATE |
| M5-03 | Integrate classroom room lifecycle & 50–100 Chromebook paginated WebRTC wall (1–2 fps wall, 15 fps focus, stop/throttle off-page streams, loading/empty/error states) | P0 | M4-01, M5-02 | Teacher/student rooms work end to end with pagination, throttling & error states | TODO |
| M5-04 | Integrate teacher commands, student telemetry & confirmed bulk controls (`Dashboard`, `ScreenCard`, `Student`, show only working actions, replace blocking `confirm()`) | P0 | M4-02, M5-02 | Message, lock, link, quality, and kick work end to end with confirmation dialogs | TODO |
| M5-05 | Integrate private-network `/api/config` through central API client (`src/lib/rtc.ts`, `useTeacherRoom`, `Student`) | P0 | M4-03, M5-01 | ICE config loads via central client with loading/error handling | TODO |
| M5-06 | Integrate admin user management & password change/reset UI (with loading, empty, and error states) | P1 | M4-04, M5-02 | Admin can create/disable users and reset passwords; teachers can change own password | TODO |
| M5-07 | Integrate TOTP MFA enrollment & login challenge UI (with loading and error states) | P1 | M4-05, M5-02 | Admin MFA enrollment and login verification work end to end | TODO |
| M5-08 | Integrate admin audit log viewer (pagination, filters, loading, empty, error states) | P1 | M4-06, M5-02 | Admin can browse and filter real audit entries end to end | TODO |
| M5-09 | Integrate optional verified ChromeOS bulk controls into `Dashboard` (shown only when configured & working, with confirmation, loading, and error states) | P1 | M4-07, M5-04 | Only supported/configured actions appear and execute with confirmation and audit logging | TODO |
| M5-99 | Remove remaining mock data and unneeded external services | P1 | All M5 feature tickets | Search finds no mock data in production paths | TODO |

## M6: Security, backup and operations

| ID | Ticket | Priority | Depends on | Done when | Status |
|---|---|---|---|---|---|
| M6-01 | Security headers and CSP | P1 | M5-99 | Headers are verified and the UI still works | TODO |
| M6-02 | Audit log for logins, permission changes and data changes | P1 | M3-04 | Entries are recorded without sensitive values | TODO |
| M6-03 | Windows Defender Firewall rules & outbound restriction guide (library LAN HTTPS inbound only, minimal outbound) | P1 | M1-04 | Another LAN device cannot reach database or backend ports | TODO |
| M6-04 | Encrypted automated PostgreSQL backups & PowerShell backup/restore scripts to a separate drive or machine | P1 | M2-02 | A restore has been tested successfully | TODO |
| M6-05 | Dependency audit and OWASP Top 10 review | P1 | M6-01 to M6-04 | No open Critical or High issue | TODO |

## M7: Testing and deployment

| ID | Ticket | Priority | Depends on | Done when | Status |
|---|---|---|---|---|---|
| M7-01 | End-to-end tests + simulated 50 & 100 student load test (CPU, memory, bandwidth report; simulated vs real Chromebook results separated) | P1 | M5-99 | All pass; 50/100 load metrics reported and SFU recommendation provided if needed | TODO |
| M7-02 | README & PowerShell runbooks: install, update, rollback, backup, restore, Chromebook CA trust, troubleshooting | P1 | M6-04 | A fresh setup works using only the README | TODO |
| M7-03 | Final audit saved as FINAL_AUDIT.md | P1 | M6-05, M7-01, M7-02 | Unverified items are listed | TODO |

---

## Bug ticket format

    BUG-001: short title
    Module / related ticket:
    Severity: Critical / High / Medium / Low
    Steps to reproduce:
    Expected result:
    Actual result:
    Error message or log (remove passwords and tokens):
    Root cause:
    Fix and test added:
    Status:

---

## Execution log

- **2026-12-06 — M0-02 (`DONE`):** Created [BACKEND_PLAN.md](file:///c:/Users/HP/Downloads/nigraan-project/nigraan/BACKEND_PLAN.md) covering features, architecture comparison (extending Node + `ws` vs. NestJS rewrite), private-network ICE/STUN/TURN strategy, PostgreSQL schema, API/WS endpoints, role-permission matrix, threat model, folder structure, and separate Facts vs. Assumptions. Changed files: `BACKEND_PLAN.md`, `TICKETS.md`. Commands: `npm run typecheck` (exit `0`), `npm run build` (exit `0`, 456 modules, 0 warnings), `npm test` (`14/14` passed). Unverified: `lint` (no lint script yet; planned in `M1-01`). Not a Git repository (no commit created).
- **2026-12-06 — M0-03 (`DONE`):** Recorded user approval of `BACKEND_PLAN.md` (`Option A`) and answers (50–100 library Chromebooks; collective `logout`/`sleep`/`mute` control goals) in [BACKEND_PLAN.md](file:///c:/Users/HP/Downloads/nigraan-project/nigraan/BACKEND_PLAN.md#L220-L246). Noted browser/ChromeOS constraints and remaining infra questions (server OS, Docker, internet, Chrome Education Upgrade). Changed files: `BACKEND_PLAN.md`, `TICKETS.md`.
- **2026-12-06 — M0-04 (`DONE`):** Added paired API (`M4-01`–`M4-07`) and frontend integration (`M5-03`–`M5-09`) tickets for every backend feature including 50–100 Chromebook scaling and collective device controls. Changed files: `TICKETS.md`. Commands: `npm run typecheck` (exit `0`), `npm run build` (exit `0`, 456 modules, 0 warnings), `npm test` (`14/14` passed). Unverified: `lint` (pending `M1-01`). Not a Git repository.
