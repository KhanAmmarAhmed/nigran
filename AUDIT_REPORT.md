# Nigraan — Comprehensive Codebase Audit Report

**Audit Scope:** Full static & build/test/dependency audit of all 35 workspace files (read-only; no source code modified).  
**Environment Observed:** Node `v24.11.1`, Vite `v7.3.8`, TypeScript `5.8`, React `19`, Tailwind CSS `v4.1`, `ws` `8.18`.

---

## Executive Scorecard

| Domain | Score | Summary |
|---|---:|---|
| **Architecture** | **7.5 / 10** | Clean, minimal, pragmatic codebase with good server bootstrap/app separation and a shared `Classroom` contract; held back by an oversized `Student.tsx`, missing route code-splitting, and lack of WebRTC/API client isolation. |
| **Performance** | **6.0 / 10** | Fast build (`0` warnings) and compact CSS (`26.16 kB`), but ships a single `421.22 kB` JS bundle with no lazy loading, no HTTP compression or `Cache-Control` on static assets, 27 continuous `width`-animating bars on Landing, and unmemoized 30-card grid renders. |
| **Security** | **6.5 / 10** | Strong baseline (constant-time password check, `Origin` validation, rate limits, room/role isolation, `0` npm vulnerabilities), but lacks token revocation, exposes `/api/config` (`ICE_SERVERS`) unauthenticated, stores bearer tokens in `sessionStorage`, leaks `perIp` entries, and has `TRUST_PROXY`/CSP gaps. |
| **Quality** | **5.5 / 10** | `tsc --noEmit` passes (`0` errors) and all 9 server security tests pass, but there are **0 frontend tests**, no linter, and several real runtime/accessibility bugs (silent WebRTC ICE failures, `MediaStream` unmount leak, missing Focus Lock focus-trap, `JSON.parse` without `try/catch`). |

---

## 1. Architecture Audit

### Tech Stack & Current Pattern
- **Frontend:** React 19 + TypeScript (`strict: true`), Vite 7 (`@tailwindcss/vite` v4), custom hash router (`src/App.tsx`), `framer-motion` 12, `react-icons/lu`, shadcn-style primitives (`class-variance-authority`, `clsx`, `tailwind-merge`).
- **Backend:** Native Node `node:http` + `ws` (`WebSocketServer` in `noServer` mode) serving both the signaling/auth API and built static `dist/` assets (`server/index.mjs`, `server/app.mjs`).
- **Media Transport:** Peer-to-peer WebRTC (`RTCPeerConnection`, `getDisplayMedia`), signaled over WebSocket.
- **State & Pattern:** Thin custom-hook + local component state (`useTeacherRoom`, `useDemoRoom`, `useLog`) conforming to a shared `Classroom` interface (`src/lib/types.ts:19-25`), allowing `Dashboard.tsx` to power both live and demo modes cleanly.

### Findings

1. **[Medium] Oversized & Tightly Coupled Page Component (`src/pages/Student.tsx:1-187`)**
   - **Risk:** `Student.tsx` combines WebRTC peer connection setup, ICE/offer signaling, quality bitrate adaptation (`setQuality`), screen capture lifecycle, `visibilitychange` tracking, WebSocket connection management, command execution, and 3 UI phases in one 187-line file. By contrast, teacher logic is cleanly extracted into `src/lib/useTeacherRoom.ts`. This makes `Student.tsx` hard to unit-test and caused lifecycle race bugs (see Quality #1).
   - **Fix:** Extract a `useStudentRoom()` hook in `src/lib/useStudentRoom.ts` mirroring `useTeacherRoom.ts`.

2. **[Medium] No Route-Level Code Splitting (`src/App.tsx:3-6`)**
   - **Risk:** `Landing`, `Teacher`, `Student`, and `Demo` (including `useDemoRoom`'s canvas generator) are all statically imported at the root, forcing every visitor to download and parse the entire application upfront.
   - **Fix:** Use `React.lazy()` + `<Suspense>` for `/teacher`, `/join`, and `/demo`.

3. **[Low] Duplicated Auth/Entry Card Shell (`src/pages/Teacher.tsx:50-66`, `src/pages/Student.tsx:127-147`)**
   - **Risk:** Both pages duplicate the exact `grid-bg` full-screen flex layout, `<Logo />` header, and animated `<Card className="p-7">` container.
   - **Fix:** Extract a lightweight `<AuthShell>` or `<PageShell>` layout component.

4. **[Low] Missing 404 / Fallback Route (`src/App.tsx:21-22`)**
   - **Risk:** Any unrecognized hash route (e.g., `#/unknown`) silently renders `<Landing />`, and any non-root HTTP path not matching a static file in `dist/` returns `404 {"error":"Not found. Run \`npm run build\` first."}` (`server/app.mjs:112`), which is misleading in production.
   - **Fix:** Add an explicit fallback UI route or redirect unknown hashes to `#/`, and return a clean generic `404` for missing static files.

5. **[Low] `describe()` Command Formatter Tight Coupling (`src/lib/useLog.ts:14-15`, `src/lib/useDemoRoom.ts:43`, `src/lib/useTeacherRoom.ts:88`)**
   - **Risk:** `describe(c)` returns `""` for `quality` commands, requiring both callers (`useDemoRoom` and `useTeacherRoom`) to remember to filter out `c.kind === "quality"` before calling `addLog`.
   - **Fix:** Return `string | null` from `describe()` and skip logging when `null`.

### Recommended Architecture (Right-Sized, No Over-Engineering)
Keep the single-process Node HTTP/WS server + Vite React SPA + shared `Classroom` interface—it fits a 30-student classroom well and avoids unnecessary databases, Redux/Zustand, or React Router overhead. Make three targeted structural improvements:
1. Extract `useStudentRoom` from `src/pages/Student.tsx` to achieve symmetric hook-based separation (`useTeacherRoom`, `useStudentRoom`, `useDemoRoom`).
2. Add a small typed signaling/API client layer in `src/lib/` (replacing raw `fetch` + untyped `any` WebSocket messages in `rtc.ts`, `Teacher.tsx`, `useTeacherRoom.ts`).
3. Lazy-load route pages in `src/App.tsx` so Landing stays tiny and Classroom/Student code loads on demand.

---

## 2. Performance Audit

### Production Build Results (`npm run build`)
- **Command:** `vite build` (`vite v7.3.8`) — **0 warnings**, built in `3.30s` (`456` modules transformed).
- **Bundle Output (measured from `dist/`):**
  - `dist/index.html`: `0.58 kB` (`0.34 kB` gzip)
  - `dist/assets/index-BcxQtCu5.css`: `26.16 kB` (`5.52 kB` gzip)
  - `dist/assets/index-D0qzk6Bw.js`: `421.22 kB` (`133.25 kB` gzip)
  - **Verification:** Confirmed `Demo screen (simulated)` and `Choose screen and join` strings are bundled inside the single main JS chunk (`dist/assets/index-D0qzk6Bw.js`).

### Findings

1. **[High] Uncompressed Static Responses & Missing `Cache-Control` Headers (`server/app.mjs:107-111`)**
   - **Risk:** When Node serves `dist/` directly (as documented in `README.md:19`), `res.end(body)` sends the full **421.22 kB** JS bundle uncompressed on every request and sets **zero `Cache-Control` headers**. Repeat visits re-download 421 kB instead of caching hashed `/assets/*` bundles, and deployments risk serving stale `index.html` alongside updated assets. Also `MIME` (`server/app.mjs:10`) lacks `.woff2`, `.webp`, `.ico`, `.json`, `.txt`.
   - **Fix:** Set `Cache-Control: public, max-age=31536000, immutable` for `/assets/*` and `Cache-Control: no-cache` for `index.html`; compress text/JS/CSS responses with `node:zlib` (`gzip`/`br`) when `Accept-Encoding` allows (or explicitly require Caddy/reverse-proxy compression).

2. **[High] Monolithic JS Bundle Without Lazy Loading (`src/App.tsx:3-6`)**
   - **Risk:** All routes and `framer-motion` features load upfront in a `421.22 kB` chunk, increasing parse/execution time on Chromebooks and mobile devices (hurting LCP/TBT/INP).
   - **Fix:** Use `React.lazy()` for route pages and replace full `framer-motion` imports with `LazyMotion` + `domAnimation` (or CSS transitions for simple fades).

3. **[Medium] 27 Continuous Layout-Thrashing `width` Animations on Landing (`src/pages/Landing.tsx:45-47`)**
   - **Risk:** The decorative 3×3 hero grid runs 27 infinite Framer Motion animations (`animate={{ width: [...] }}`, `repeat: Infinity`). Animating CSS `width` forces browser **Layout** recalculations continuously rather than using GPU-composited transforms.
   - **Fix:** Animate `scaleX` with `transform-origin: left` (GPU-composited) or CSS `@keyframes`, and pause when off-screen/reduced-motion.

4. **[Medium] Blocking Route Transition Delay (`src/App.tsx:26-30`)**
   - **Risk:** `<AnimatePresence mode="wait">` with `transition={{ duration: 0.2 }}` delays mounting the new route for 200ms on every navigation, plus `Landing.tsx:31` adds an extra `0.6s` hero fade-in (`initial={{ opacity: 0, y: 24 }}`) directly over the LCP `<h1>` element.
   - **Fix:** Remove the root `AnimatePresence mode="wait"` wrapper (or shorten/remove exit delay) and render the hero `<h1>` immediately visible at `opacity: 1` for instant LCP.

5. **[Medium] Unmemoized 30-Tile Dashboard Grid + Framer `layout` Projections (`src/components/Dashboard.tsx:101-106`, `src/components/ScreenCard.tsx:15-18`)**
   - **Risk:** Typing in `Search students` (`query`) or the message/link dialog (`text`) re-renders `Dashboard` and all up to 30 `<ScreenCard>` children (each receiving fresh inline callbacks and wrapped in `<motion.div layout>`). Additionally, `confirm(...)` on `Dashboard.tsx:104` synchronously blocks the main JS thread.
   - **Fix:** Wrap `ScreenCard` in `React.memo`, stabilize callbacks (`useCallback` or passing student `id`), remove `layout` from individual cards when filtering/searching, and replace `window.confirm()` with an async `<Dialog>`.

6. **[Low] Undeclared/Unloaded Display Font (`src/index.css:12`)**
   - **Risk:** `--font-display` specifies `"Space Grotesk"`, which is never loaded via `@font-face`, `@fontsource`, or `<link>`, so browsers silently fall back to `"Avenir Next"` / `"Segoe UI"` / `system-ui`. (Note: positive for performance since there are zero render-blocking external font requests or font-swap CLS.)
   - **Fix:** Either remove `"Space Grotesk"` from `--font-display` to reflect actual rendering, or self-host `Space Grotesk` as a subset `.woff2` with `font-display: swap`.

### Core Web Vitals Assessment (Code & Bundle Analysis; Lighthouse CLI Unavailable)
- **LCP:** Potentially degraded on slower Chromebooks/networks due to pure CSR (`<div id="root"></div>`), `421.22 kB` uncompressed JS when served by Node, no asset caching, and `opacity: 0` initial state on the hero `<h1>` (`Landing.tsx:31`).
- **INP:** At risk during active classrooms when `confirm()` blocks the main thread (`Dashboard.tsx:104`), or during search/compose typing across 30 unmemoized `<ScreenCard>` video elements.
- **CLS:** Likely low (`aspect-video` reserves video space, no webfont swap), though conditional `notice` banners (`Dashboard.tsx:62`, `Student.tsx:157`) insert above content without reserved space.

---

## 3. Security Audit (OWASP Top 10 & Dependency Audit)

### Dependency Audit (`npm audit --json`)
- **Result:** **0 vulnerabilities** (`0` critical, `0` high, `0` moderate, `0` low) across 191 total dependencies (`11` prod, `179` dev).

### Findings

1. **[High] No Server-Side Token Revocation / Logout (`server/app.mjs:59, 98-101`, `src/pages/Teacher.tsx:30`)**
   - **OWASP:** A01 Broken Access Control / A07 Identification and Authentication Failures.
   - **Risk:** Clicking **End session** only removes the token from `sessionStorage` on the client (`Teacher.tsx:30`). The 8-hour token remains valid in `tokens` on the server; anyone who captured it can still create rooms (`create-room`) for up to 8 hours. Also, a single token can open up to 100 rooms simultaneously (`server/app.mjs:151`).
   - **Fix:** Add `POST /api/logout` to delete the token from `tokens`, call it on `exit()`, and cap active rooms per token (e.g., 1).

2. **[High] Unauthenticated `/api/config` Exposes `ICE_SERVERS` (`server/app.mjs:79`, `README.md:29`)**
   - **OWASP:** A01 Broken Access Control / A04 Insecure Design.
   - **Risk:** `GET /api/config` returns `ICE_SERVERS` to any unauthenticated caller without even checking `originOk`. `README.md:29` advises putting TURN server entries into `ICE_SERVERS`; if static TURN credentials (`username`/`credential`) are configured there, anyone on the internet can harvest and abuse the TURN relay.
   - **Fix:** Gate `/api/config` behind teacher auth or valid room code (or generate short-lived HMAC TURN credentials via coturn `use-auth-secret` per session).

3. **[High] Reverse-Proxy IP Spoofing & Loopback Bind Risk (`server/index.mjs:20`, `server/app.mjs:64`)**
   - **OWASP:** A05 Security Misconfiguration.
   - **Risk:** `server/index.mjs:20` calls `.listen(port)` (binding all network interfaces `0.0.0.0`/`::`). If an operator sets `TRUST_PROXY=1` without a host firewall blocking port `8787`, any attacker hitting `:8787` directly can forge `X-Forwarded-For` to bypass `loginFails` (5/min) and `joinFails` (10/min) rate limits and the `perIp` WebSocket limit.
   - **Fix:** When `trustProxy` is enabled, default host binding to `127.0.0.1` (configurable via `HOST`).

4. **[Medium] Bearer Token Stored in `sessionStorage` (`src/pages/Teacher.tsx:11, 25, 41`)**
   - **OWASP:** A02 Cryptographic Failures.
   - **Risk:** `sessionStorage` is readable by any JavaScript executing in the origin (amplifying any future XSS or malicious browser extension into full teacher session hijacking).
   - **Fix:** Issue the session token as an `HttpOnly; Secure; SameSite=Strict` cookie from `POST /api/login` and validate the cookie on WebSocket upgrade (`server/app.mjs:118`), removing token handling from JS.

5. **[Medium] `perIp` WebSocket Map Memory Leak (`server/app.mjs:117, 121, 222`)**
   - **OWASP:** A04 Insecure Design (Availability / DoS).
   - **Risk:** `perIp.set(ws.ip, perIp.get(ws.ip) - 1)` decrements on socket `close` but never deletes keys reaching `0`. Over long server uptimes with many distinct student IPs, `perIp` grows monotonically.
   - **Fix:** Delete the key from `perIp` when the decremented count is `<= 0`.

6. **[Medium] Weak Origin Fallback When `ALLOWED_ORIGIN` Is Unset (`server/app.mjs:65-70`)**
   - **OWASP:** A05 Security Misconfiguration.
   - **Risk:** When `ALLOWED_ORIGIN` is empty, `originOk` checks `new URL(origin).host === req.headers.host`. This ignores scheme (`http:` vs `https:`), trusts the `Host` header (vulnerable if a proxy passes unvalidated `Host` headers), and `ALLOWED_ORIGIN` is empty by default in `.env.example:5`.
   - **Fix:** Require `ALLOWED_ORIGIN` in production (warn or refuse non-localhost startup without it), and compare full `origin` (`protocol + host`).

7. **[Medium] Security Headers & CSP Gaps (`server/app.mjs:11-17`)**
   - **OWASP:** A05 Security Misconfiguration / A03 Injection.
   - **Risk:**
     - CSP allows `style-src 'self' 'unsafe-inline'` (driven by Framer Motion inline styles) and omits explicit `object-src 'none'`.
     - Missing `X-Frame-Options: DENY` fallback alongside `frame-ancestors 'none'`.
     - `Strict-Transport-Security: max-age=31536000` is sent even on plain `http://localhost` and lacks `includeSubDomains`.
   - **Fix:** Add `object-src 'none'` and `X-Frame-Options: DENY`; emit `Strict-Transport-Security` only when HTTPS (`req.socket.encrypted` or `trustProxy` with `x-forwarded-proto === "https"`).

8. **[Medium] Unstripped WebRTC ICE Candidate Object (`server/app.mjs:52-53`)**
   - **OWASP:** A05 Security Misconfiguration / A08 Integrity Failures.
   - **Risk:** `cleanSignal` validates `d.candidate.candidate` length, then returns `{ candidate: d.candidate }` verbatim—forwarding arbitrary extra JSON keys between peers.
   - **Fix:** Whitelist only `{ candidate, sdpMid, sdpMLineIndex, usernameFragment }` with type/length checks.

9. **[Medium] Missing Security Event Logging & Weak Single-Password Auth (`server/index.mjs:7-11`, `server/app.mjs:91-94`)**
   - **OWASP:** A07 Auth Failures / A09 Security Logging and Monitoring Failures.
   - **Risk:** Failed logins, 429 rate-limit triggers, rejected origins, invalid tokens, and room creations/closures emit zero logs. Additionally, all teachers share one static `TEACHER_PASSWORD`, and the temporary auto-generated password is printed in plaintext to stdout (`server/index.mjs:10`).
   - **Fix:** Log security events (without logging passwords/tokens) with timestamp, event type, and IP; avoid printing credentials in production mode (`NODE_ENV=production`).

10. **[Low] Unclosed Request Stream on `413` & Startup Crash on Bad `ICE_SERVERS` (`server/app.mjs:88`, `server/index.mjs:18`)**
    - **Risk:** Returning `413` inside `for await (const chunk of req)` leaves the incoming stream un-destroyed; invalid JSON in `ICE_SERVERS` throws an uncaught `SyntaxError` at boot.
    - **Fix:** Call `req.destroy()` on `413` and validate `ICE_SERVERS` with a clear startup error message.

11. **[Low] No Client-Side Protocol Guard on Received Links (`src/pages/Student.tsx:101, 167`)**
    - **Risk:** Although `server/app.mjs:43` restricts links to `http:`/`https:`, `Student.tsx` renders `href={i.value}` without verifying the protocol client-side (missing defense-in-depth).
    - **Fix:** Check `^https?:\/\/` before rendering `<a>` in `Student.tsx`.

---

## 4. Quality Audit (Error Handling, States, Accessibility, Responsiveness, Tests)

1. **[High] Zero Frontend & E2E Test Coverage (`package.json:14`, `server/server.test.mjs`)**
   - **Risk:** Only 9 server tests exist (`npm test` passes 9/9). There are **0 frontend unit, component, or E2E tests** and **no ESLint/formatting scripts**. Consequently, hook dependency bugs and WebRTC/UI regressions go undetected.
   - **Fix:** Add ESLint (`eslint-plugin-react-hooks`, `jsx-a11y`) and Vitest + React Testing Library tests for `Student`, `Teacher`, `Dashboard`, and `signalQueue`.

2. **[High] WebRTC ICE/Connection Failures Are Never Surfaced (`src/lib/useTeacherRoom.ts:30-40`, `src/pages/Student.tsx:77-79`)**
   - **Risk:** Neither peer monitors `pc.onconnectionstatechange` or `pc.oniceconnectionstatechange`. If NAT/firewall blocks P2P media (e.g., missing TURN server), the student sees `"Your teacher can see your shared screen"` while the teacher sees `"Waiting for screen"` indefinitely with no error or retry.
   - **Fix:** Watch `pc.connectionState` / `pc.iceConnectionState` on both sides and display an actionable error/ICE-failed state.

3. **[High] `MediaStream` Leak & Premature Stream Destruction in `Student.tsx` (`src/pages/Student.tsx:38, 68-122`)**
   - **Risk:**
     1. `getIceServers()` is `await`ed *after* `getDisplayMedia()` (`line 70, 77`) and *before* `session.current` is assigned (`line 122`). If the student navigates away while `getIceServers()` is pending, `useEffect` unmount cleanup (`line 38`) sees `session.current === null` and leaks an active screen-capture `MediaStream`.
     2. If the student mistypes the room code (or enters whitespace-only `name`), the server sends `{ type: "error" }`, triggering `end()` (`line 116`) which **stops the `MediaStream`**, forcing the student to re-grant browser screen-share permission on retry.
   - **Fix:** Track `screen` and `pc` in cleanup inside `join`/unmount regardless of `getIceServers()` timing; validate room code/name (e.g., via a lightweight room-check or WS `join` before `getDisplayMedia`—note `getDisplayMedia` requires a direct click, so split into Step 1: Join room, Step 2: Click "Share screen").

4. **[High] Focus Lock Overlay Lacks Focus Trapping & `aria-modal` (`src/pages/Student.tsx:176-183`)**
   - **Risk:** `role="alertdialog"` is rendered as a `motion.div`, not a `<dialog>` or focus-trapped container, and lacks `aria-modal="true"`. Keyboard users can still Tab to and activate controls hidden behind the `fixed inset-0` overlay.
   - **Fix:** Use `<Dialog>` (or `inert` on background `<main>`/`<header>` + auto-focus on the "Leave session" button + `aria-modal="true"`).

5. **[Medium] Unhandled `JSON.parse` & `fetch` Failures (`src/lib/rtc.ts:3, 11`, `src/pages/Teacher.tsx:38-40`)**
   - **Risk:** `rtc.ts:11` calls `JSON.parse(e.data)` without `try/catch`; `Teacher.tsx:39` calls `await res.json()` unconditionally (crashes with raw `SyntaxError` if a proxy returns an HTML 502/504 page); `rtc.ts:3` doesn't check `res.ok` or validate `Array.isArray(iceServers)`.
   - **Fix:** Wrap `JSON.parse` in `try/catch`, check `res.ok` and `Content-Type` before parsing JSON in `Teacher.tsx`, and default `iceServers` safely.

6. **[Medium] React Hook `exhaustive-deps` Violation & `names` Map Leak (`src/lib/useTeacherRoom.ts:58, 66, 82`)**
   - **Risk:** `useEffect` depends only on `[token]` (`line 82`), capturing a stale `onAuthFail` callback (`line 66`). Also `names.current` (`line 52`) is never cleaned up when students leave (`line 55-58`).
   - **Fix:** Store `onAuthFail` in a `useRef` updated on render, and delete `names.current.delete(m.id)` on `student-left` (after logging).

7. **[Medium] `Dashboard.tsx` State & UX Bugs (`src/components/Dashboard.tsx:37, 43, 52, 104, 126`)**
   - **Risk:**
     1. **Line 43:** `/^https?:\/\//i.test(text)` tests untrimmed `text`; `"  http://a.com"` becomes `"https://http://a.com"`.
     2. **Line 52:** `copied` becomes `true` permanently and clipboard errors are unhandled.
     3. **Line 104:** Uses blocking native `confirm()`.
     4. **Line 126 + 37:** If a focused student stops sharing, the dialog auto-hides (`focused.sharing` is false) without resetting `focusId` or lowering quality back to `"low"`, causing the dialog to pop back open unexpectedly if they share again.
   - **Fix:** Test `text.trim()`, reset `copied` after ~2s with `.catch()`, replace `confirm()` with `<Dialog>`, and clear `focusId` in an effect if `!focused?.sharing`.

8. **[Medium] Accidental Room Destruction When Clicking `<Logo />` (`src/pages/Teacher.tsx:13-22`, `src/components/Logo.tsx:3`)**
   - **Risk:** Clicking the Nigraan logo while hosting a live room navigates `#/` -> unmounts `Room` -> closes WS -> immediately terminates the session for all 30 students without confirmation.
   - **Fix:** Prompt for confirmation or attach a `beforeunload`/navigation guard when a room is active.

9. **[Low] Minor Accessibility & Responsiveness Polish (`src/pages/Landing.tsx`, `src/components/ScreenCard.tsx:27, 31`)**
   - `Landing.tsx` has no `<main>` landmark or skip-to-content link.
   - `ScreenCard.tsx:27` shows the enlarge icon only on hover (`group-hover:opacity-100`), not `group-focus-visible:opacity-100`; long student names truncate without a `title` tooltip (`line 31`).
   - `Student.tsx` (`name` input) accepts whitespace-only strings (`"   "`) client-side before failing server-side (`isText`) and destroying the screen share.

---

## 5. Phased Fix Plan (Critical / High First)

### Phase 1 — High-Severity Security & Reliability Fixes
1. **Token lifecycle & auth:** Add `POST /api/logout` token revocation, migrate token storage from `sessionStorage` to `HttpOnly; SameSite=Strict` cookies, and cap active rooms per teacher session (`server/app.mjs`, `Teacher.tsx`).
2. **Protect `/api/config` & proxy binding:** Require auth/room code for `/api/config` (`ICE_SERVERS`), bind to `127.0.0.1` when `TRUST_PROXY=1`, enforce full origin + protocol check when `ALLOWED_ORIGIN` is set, and fix the `perIp` map leak (`server/app.mjs`, `server/index.mjs`).
3. **Harden headers & signal validation:** Add `object-src 'none'`, `X-Frame-Options: DENY`, HTTPS-conditional HSTS, strict candidate property whitelisting in `cleanSignal`, `req.destroy()` on `413`, and structured security event logging (`server/app.mjs`).
4. **Fix student lifecycle & WebRTC observability:** Prevent `MediaStream` leak during `getIceServers()`, avoid destroying screen capture on join validation errors, monitor `pc.connectionState`/`iceConnectionState` on both teacher and student, and add Focus Lock focus-trapping / `inert` (`Student.tsx`, `useTeacherRoom.ts`).

### Phase 2 — Performance & Bundle Optimization
5. **Static caching & compression:** Add `Cache-Control` (`immutable` for hashed `/assets/*`, `no-cache` for `index.html`), missing MIME types, and `zlib` gzip/brotli compression in `server/app.mjs`.
6. **Code splitting & animation trim:** Lazy-load `/teacher`, `/join`, `/demo` in `App.tsx`, switch to `LazyMotion` (`domAnimation`), remove the 200ms `AnimatePresence mode="wait"` route delay and initial `opacity: 0` on the hero `<h1>`, and replace 27 `width` animations in `Landing.tsx` with `scaleX`.
7. **Memoize classroom grid:** Memoize `ScreenCard`, stabilize handlers, and replace `window.confirm()` with an async `<Dialog>` (`Dashboard.tsx`, `ScreenCard.tsx`).

### Phase 3 — Architecture, Quality & Test Coverage
8. **Refactor & harden client boundaries:** Extract `useStudentRoom.ts`, wrap `JSON.parse` / `res.json()` safely (`rtc.ts`, `Teacher.tsx`), fix `Dashboard.tsx` URL trimming / `copied` reset / `focusId` cleanup / `Logo` exit guard, and fix `useTeacherRoom.ts` `onAuthFail` ref + `names` cleanup.
9. **Add linting & test suite:** Configure ESLint (`react-hooks`, `jsx-a11y`), expand `server/server.test.mjs` (rate limits, limits, headers, static serving, `TRUST_PROXY`, `cleanSignal`), and add Vitest + React Testing Library tests for hooks and components.

---

## 6. Things That Could NOT Be Verified

1. **Git History Secret Scan:** The workspace is **not a git repository** (`git status` / `git log` failed with `fatal: not a git repository`), so historical commits could not be scanned for leaked secrets or passwords.
2. **Live Lighthouse / Real-Browser Core Web Vitals (LCP, INP, CLS):** `lighthouse` CLI is not installed locally in the project or global environment (`where.exe lighthouse` returned not found, `npx --no` aborted offline), so numeric Lighthouse scores and live-measured LCP/INP/CLS could not be collected.
3. **Live Multi-Peer WebRTC Media & TURN Behavior:** End-to-end `getDisplayMedia()` screen capture, 30-student WebRTC mesh bandwidth/CPU load, and cross-NAT TURN traversal were not executed in live browser sessions.
4. **External Reverse Proxy Configuration:** Only the repository code and `README.md` example Caddyfile were inspected; any production Caddy/nginx configuration, TLS setup, or OS firewall rules for port `8787` lie outside this codebase.

