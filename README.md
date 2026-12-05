# Nigraan

Consent-based live screen monitoring for classrooms and libraries (React, TypeScript, Tailwind CSS,
shadcn-style components, Framer Motion, react-icons, Node + ws, WebRTC).

## Run (Node 22+)

    npm install
    cp .env.example .env     # set TEACHER_PASSWORD (12+ characters)
    npm run dev              # open http://localhost:5173

- Teacher: `#/teacher` · Student: `#/join` · Demo (no server needed for data): `#/demo`
- Without `TEACHER_PASSWORD`, a temporary password is printed in the terminal.
- `npm test` runs the server security tests.

## Production

    npm run build
    npm start                # serves dist/ and the API on PORT (8787)

Screen sharing works only on HTTPS (or localhost), so other devices on your network need an
HTTPS reverse proxy. Example Caddyfile:

    monitor.myschool.edu {
      reverse_proxy localhost:8787
    }

Set `ALLOWED_ORIGIN=https://monitor.myschool.edu` and `TRUST_PROXY=1`, and firewall port 8787.
Add a TURN server to `ICE_SERVERS` if teacher and students are on different or restrictive networks.

## Limits

- Students must approve sharing each time and can stop at any moment.
- Focus lock covers only the Nigraan tab. No remote mouse/keyboard control or device lock.
- Up to 30 students per room; video is peer to peer, so test your teacher PC and Wi-Fi.
- Rooms live in memory and close when the teacher disconnects or reloads.

------------------------------------------------------------------------------------------------
4. Resume with this prompt:
---------------------------
text
The previous run stopped midway because the quota was reached. Resume safely in AUTO MODE.

1. Read TICKETS.md and BACKEND_PLAN.md. Check git status, the last commit and its changed files.
2. Do not start over, revert changes or repeat DONE tickets.
3. Treat the interrupted ticket as IN PROGRESS, even if partly marked complete. If my last answers are not yet recorded in the plan and tickets, record them.
4. Check that package.json, the lockfile and installed packages are consistent.
5. Run typecheck, lint, build and tests. Fix failures, including the pending type update in Student.tsx, without weakening tests or disabling lint rules just to pass.
6. Check that no UI design or existing behaviour changed unintentionally.
7. Mark the ticket DONE only when its "Done when" conditions pass. Record real results in the execution log and commit locally.
8. Then continue to the next unblocked ticket.

To save quota: read only the files needed for the current ticket, keep reports short, and after each ticket write a "Resume from here" note in TICKETS.md.
-----------------------------------------------------------------------------------------------