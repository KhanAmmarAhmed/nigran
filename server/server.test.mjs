import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import WebSocket from "ws";
import { createApp } from "./app.mjs";

const password = "correct-horse-battery";
let server, base, origin;
const sockets = [];
const events = [];

before(async () => {
  server = createApp({ password, iceServers: [{ urls: "stun:test.invalid:3478" }], onSecurityEvent: (e) => events.push(e) });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  origin = `http://127.0.0.1:${server.address().port}`;
  base = origin.replace("http", "ws") + "/ws";
});
after(() => {
  sockets.forEach((s) => s.terminate());
  server.close();
});

const login = (pw, o = origin) =>
  fetch(`${origin}/api/login`, { method: "POST", headers: { Origin: o }, body: JSON.stringify({ password: pw }) });

const cookieOf = (res) => res.headers.get("set-cookie")?.split(";")[0] ?? "";

async function client(cookie = "") {
  const ws = new WebSocket(base, { origin, ...(cookie && { headers: { Cookie: cookie } }) });
  sockets.push(ws);
  const queue = [], waiting = [];
  ws.on("message", (m) => (waiting.shift() ?? ((v) => queue.push(v)))(JSON.parse(m)));
  await new Promise((r, j) => ws.once("open", r).once("error", j));
  return {
    send: (m) => ws.send(JSON.stringify(m)),
    next: () => (queue.length ? Promise.resolve(queue.shift()) : new Promise((r) => waiting.push(r))),
  };
}

async function room() {
  const res = await login(password);
  const cookie = cookieOf(res);
  const teacher = await client(cookie);
  teacher.send({ type: "create-room" });
  const { code } = await teacher.next();
  const student = await client();
  student.send({ type: "join", code, name: "Ali", consent: true });
  const { id } = await student.next();
  await teacher.next();
  return { teacher, student, code, id, cookie };
}

test("room code has 6 characters and teacher sees the student", async () => {
  const { code, id } = await room();
  assert.match(code, /^[A-Z2-9]{6}$/);
  assert.ok(id);
});

test("join without consent is refused", async () => {
  const { code } = await room();
  const s = await client();
  s.send({ type: "join", code, name: "Sara" });
  assert.equal((await s.next()).message, "Consent is required.");
});

test("create-room without a valid session cookie is refused", async () => {
  const c = await client("nigraan_token=nope");
  c.send({ type: "create-room" });
  assert.equal((await c.next()).message, "auth");
});

test("single teacher session cannot open multiple rooms", async () => {
  const { cookie } = await room();
  const second = await client(cookie);
  second.send({ type: "create-room" });
  assert.equal((await second.next()).message, "You already have an active room.");
});

test("logout revokes session token", async () => {
  const res = await login(password);
  const cookie = cookieOf(res);
  assert.equal((await fetch(`${origin}/api/session`, { headers: { Cookie: cookie } })).status, 200);
  const out = await fetch(`${origin}/api/logout`, { method: "POST", headers: { Origin: origin, Cookie: cookie } });
  assert.equal(out.status, 200);
  assert.equal((await fetch(`${origin}/api/session`, { headers: { Cookie: cookie } })).status, 401);
  const ws = await client(cookie);
  ws.send({ type: "create-room" });
  assert.equal((await ws.next()).message, "auth");
});

test("/api/config requires teacher auth or valid room code", async () => {
  assert.equal((await fetch(`${origin}/api/config`)).status, 401);
  assert.equal((await fetch(`${origin}/api/config?code=ZZZZZZ`)).status, 404);
  const { code, cookie } = await room();
  const byCode = await fetch(`${origin}/api/config?code=${code}`);
  assert.equal(byCode.status, 200);
  assert.equal((await byCode.json()).iceServers[0].urls, "stun:test.invalid:3478");
  const byCookie = await fetch(`${origin}/api/config`, { headers: { Cookie: cookie } });
  assert.equal(byCookie.status, 200);
});

test("cleanSignal strips unexpected fields from ICE candidates", async () => {
  const { teacher, student, id } = await room();
  student.send({ type: "signal", data: { candidate: { candidate: "candidate:1 1 UDP 1 127.0.0.1 9 typ host", sdpMid: "0", sdpMLineIndex: 0, extraInjected: "drop-me" } } });
  const msg = await teacher.next();
  assert.equal(msg.from, id);
  assert.equal(msg.data.candidate.extraInjected, undefined);
  assert.equal(msg.data.candidate.sdpMid, "0");
});

test("security headers include X-Frame-Options, object-src none, and omit HSTS on HTTP", async () => {
  const res = await fetch(`${origin}/api/health`);
  assert.equal(res.headers.get("x-frame-options"), "DENY");
  assert.match(res.headers.get("content-security-policy") ?? "", /object-src 'none'/);
  assert.equal(res.headers.get("strict-transport-security"), null);
  assert.ok(events.some((e) => e.event === "room_created"));
});

test("a student cannot send commands", async () => {
  const { student, id } = await room();
  student.send({ type: "command", to: id, command: { kind: "lock", on: true } });
  assert.equal((await student.next()).message, "Not allowed");
});

test("one teacher cannot command another room's student", async () => {
  const a = await room(), b = await room();
  a.teacher.send({ type: "command", to: b.id, command: { kind: "message", text: "intruder" } });
  b.teacher.send({ type: "command", to: b.id, command: { kind: "message", text: "owner" } });
  assert.equal((await b.student.next()).command.text, "owner");
});

test("javascript: links are rejected, https links pass", async () => {
  const { teacher, student, id } = await room();
  teacher.send({ type: "command", to: id, command: { kind: "link", url: "javascript:alert(1)" } });
  assert.equal((await teacher.next()).message, "Invalid command");
  teacher.send({ type: "command", to: id, command: { kind: "link", url: "https://example.com" } });
  assert.equal((await student.next()).command.url, "https://example.com/");
});

test("kick removes the student", async () => {
  const { teacher, student, id } = await room();
  teacher.send({ type: "kick", to: id });
  assert.equal((await student.next()).type, "room-closed");
  assert.equal((await teacher.next()).type, "student-left");
});

test("foreign origin is refused", async () => {
  assert.equal((await login(password, "https://evil.example")).status, 403);
});

test("login is rate limited after 5 failures", async () => {
  for (let i = 0; i < 5; i++) assert.equal((await login("wrong")).status, 401);
  assert.equal((await login(password)).status, 429);
});
