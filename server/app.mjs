import { createServer } from "node:http";
import { createHash, randomBytes, randomInt, randomUUID, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import { extname, join, resolve, sep } from "node:path";
import { WebSocketServer } from "ws";

const MAX_STUDENTS = 30;
const TOKEN_TTL = 8 * 60 * 60 * 1000;
const TOKEN_COOKIE = "nigraan_token";
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const HEADERS = {
  "Content-Security-Policy": "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self' blob:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "Permissions-Policy": "display-capture=(self), camera=(), microphone=()",
};

const sha = (s) => createHash("sha256").update(s).digest();
const isText = (v, max) => typeof v === "string" && v.trim().length > 0 && v.length <= max;

function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    const k = part.slice(0, eq).trim();
    const v = part.slice(eq + 1).trim();
    if (!k) continue;
    try { out[k] = decodeURIComponent(v); } catch { out[k] = v; }
  }
  return out;
}

const cookieHeader = (value, maxAge, secure) =>
  `${TOKEN_COOKIE}=${encodeURIComponent(value)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${secure ? "; Secure" : ""}`;

/** Fixed-window counter. */
function limiter(max, windowMs) {
  const hits = new Map();
  const get = (key) => {
    const now = Date.now();
    let e = hits.get(key);
    if (!e || e.reset < now) hits.set(key, (e = { n: 0, reset: now + windowMs }));
    if (hits.size > 10000) for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
    return e;
  };
  return { blocked: (k) => get(k).n >= max, hit: (k) => ++get(k).n <= max };
}

function cleanCommand(c) {
  if (!c || typeof c !== "object") return null;
  if (c.kind === "message" && isText(c.text, 500)) return { kind: "message", text: c.text.trim() };
  if (c.kind === "lock" && typeof c.on === "boolean") return { kind: "lock", on: c.on };
  if (c.kind === "quality" && (c.level === "low" || c.level === "high")) return { kind: "quality", level: c.level };
  if (c.kind === "link" && isText(c.url, 2000)) {
    try {
      const u = new URL(c.url);
      if (["http:", "https:"].includes(u.protocol) && !u.username && !u.password) return { kind: "link", url: u.href };
    } catch {}
  }
  return null;
}

function cleanSignal(d) {
  if (d?.description && ["offer", "answer"].includes(d.description.type) && isText(d.description.sdp, 50000))
    return { description: { type: d.description.type, sdp: d.description.sdp } };
  if (d?.candidate && typeof d.candidate === "object" && typeof d.candidate.candidate === "string" && d.candidate.candidate.length <= 2000) {
    const c = { candidate: d.candidate.candidate };
    if (d.candidate.sdpMid === null || (typeof d.candidate.sdpMid === "string" && d.candidate.sdpMid.length <= 64))
      c.sdpMid = d.candidate.sdpMid;
    if (d.candidate.sdpMLineIndex === null || (typeof d.candidate.sdpMLineIndex === "number" && Number.isInteger(d.candidate.sdpMLineIndex) && d.candidate.sdpMLineIndex >= 0 && d.candidate.sdpMLineIndex <= 64))
      c.sdpMLineIndex = d.candidate.sdpMLineIndex;
    if (typeof d.candidate.usernameFragment === "string" && d.candidate.usernameFragment.length <= 256)
      c.usernameFragment = d.candidate.usernameFragment;
    return { candidate: c };
  }
  return null;
}

export function createApp({
  password,
  allowedOrigin = "",
  trustProxy = false,
  iceServers = [],
  distDir = resolve("dist"),
  onSecurityEvent = (entry) => console.warn(JSON.stringify(entry)),
}) {
  if (!password || password.length < 12) throw new Error("TEACHER_PASSWORD must be at least 12 characters");
  const tokens = new Map(); // token -> expiry
  const rooms = new Map(); // code -> { teacher, token, students: Map<id, ws> }
  const loginFails = limiter(5, 60_000);
  const joinFails = limiter(10, 60_000);

  const secLog = (event, details = {}) => onSecurityEvent({ ts: new Date().toISOString(), event, ...details });
  const ipOf = (req) => (trustProxy && req.headers["x-forwarded-for"]?.split(",").at(-1).trim()) || req.socket.remoteAddress;
  const isHttps = (req) =>
    Boolean(req.socket.encrypted || (trustProxy && req.headers["x-forwarded-proto"]?.split(",")[0]?.trim() === "https"));
  const originOk = (req) => {
    const origin = req.headers.origin;
    if (!origin) return false;
    if (allowedOrigin) return origin === allowedOrigin;
    try {
      const u = new URL(origin);
      return u.protocol === (isHttps(req) ? "https:" : "http:") && u.host === req.headers.host;
    } catch {
      return false;
    }
  };
  const headersFor = (req) =>
    isHttps(req) ? { ...HEADERS, "Strict-Transport-Security": "max-age=31536000; includeSubDomains" } : HEADERS;
  const getCookieToken = (req) => parseCookies(req.headers.cookie)[TOKEN_COOKIE];
  const hasValidToken = (token) => typeof token === "string" && (tokens.get(token) ?? 0) > Date.now();
  const reply = (req, res, status, body, extraHeaders = {}) => {
    res.writeHead(status, { ...headersFor(req), "Content-Type": "application/json", "Cache-Control": "no-store", ...extraHeaders });
    res.end(JSON.stringify(body));
  };

  const server = createServer(async (req, res) => {
    const path = req.url.split("?")[0];
    if (path === "/api/health") return reply(req, res, 200, { ok: true });
    if (path === "/api/session" && req.method === "GET") {
      if (!hasValidToken(getCookieToken(req))) return reply(req, res, 401, { authenticated: false });
      return reply(req, res, 200, { authenticated: true });
    }
    if (path === "/api/config" && req.method === "GET") {
      if (hasValidToken(getCookieToken(req))) return reply(req, res, 200, { iceServers });
      const ip = ipOf(req);
      if (joinFails.blocked(ip)) {
        secLog("config_rate_limited", { ip });
        return reply(req, res, 429, { error: "Too many wrong codes. Wait a minute." });
      }
      const url = new URL(req.url, "http://localhost");
      const code = (url.searchParams.get("code") ?? "").trim().toUpperCase();
      if (!code) return reply(req, res, 401, { error: "Unauthorized" });
      if (!rooms.has(code)) {
        joinFails.hit(ip);
        return reply(req, res, 404, { error: "Room not found. Check the code." });
      }
      return reply(req, res, 200, { iceServers });
    }
    if (path === "/api/login" && req.method === "POST") {
      const ip = ipOf(req);
      if (!originOk(req)) {
        secLog("origin_rejected", { path, ip });
        return reply(req, res, 403, { error: "Origin not allowed" });
      }
      if (loginFails.blocked(ip)) {
        secLog("login_rate_limited", { ip });
        return reply(req, res, 429, { error: "Too many attempts. Wait a minute." });
      }
      let raw = "";
      try {
        for await (const chunk of req) {
          raw += chunk;
          if (raw.length > 2000) {
            req.destroy();
            return reply(req, res, 413, { error: "Request too large" });
          }
        }
        const given = JSON.parse(raw).password;
        if (typeof given !== "string" || !timingSafeEqual(sha(given), sha(password))) {
          loginFails.hit(ip);
          secLog("login_failed", { ip });
          return reply(req, res, 401, { error: "Wrong password" });
        }
      } catch {
        return reply(req, res, 400, { error: "Bad request" });
      }
      for (const [t, exp] of tokens) if (exp < Date.now()) tokens.delete(t);
      const token = randomBytes(32).toString("base64url");
      tokens.set(token, Date.now() + TOKEN_TTL);
      secLog("login_success", { ip });
      return reply(req, res, 200, { ok: true }, { "Set-Cookie": cookieHeader(token, TOKEN_TTL / 1000, isHttps(req)) });
    }
    if (path === "/api/logout" && req.method === "POST") {
      const ip = ipOf(req);
      if (!originOk(req)) {
        secLog("origin_rejected", { path, ip });
        return reply(req, res, 403, { error: "Origin not allowed" });
      }
      const token = getCookieToken(req);
      if (token) {
        tokens.delete(token);
        for (const room of rooms.values()) if (room.token === token) leave(room.teacher);
        secLog("logout", { ip });
      }
      return reply(req, res, 200, { ok: true }, { "Set-Cookie": cookieHeader("", 0, isHttps(req)) });
    }
    if (path.startsWith("/api/")) return reply(req, res, 404, { error: "Not found" });

    let file = resolve(join(distDir, path === "/" ? "index.html" : path));
    if (!file.startsWith(distDir + sep)) file = join(distDir, "index.html");
    try {
      const body = await readFile(file);
      res.writeHead(200, { ...headersFor(req), "Content-Type": MIME[extname(file)] ?? "application/octet-stream" });
      res.end(body);
    } catch {
      reply(req, res, 404, { error: "Not found. Run `npm run build` first." });
    }
  });

  const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });
  const perIp = new Map();
  server.on("upgrade", (req, socket, head) => {
    const ip = ipOf(req);
    if (req.url !== "/ws" || !originOk(req) || (perIp.get(ip) ?? 0) >= 100) {
      secLog("ws_rejected", { ip, url: req.url });
      return socket.destroy();
    }
    perIp.set(ip, (perIp.get(ip) ?? 0) + 1);
    const authToken = getCookieToken(req);
    wss.handleUpgrade(req, socket, head, (ws) => {
      ws.ip = ip;
      ws.authToken = authToken;
      wss.emit("connection", ws);
    });
  });

  const send = (ws, msg) => ws?.readyState === 1 && ws.send(JSON.stringify(msg));
  const fail = (ws, message) => send(ws, { type: "error", message });

  function leave(ws) {
    const room = rooms.get(ws.room);
    if (!room) return;
    if (ws.role === "teacher") {
      secLog("room_closed", { code: ws.room, ip: ws.ip });
      rooms.delete(ws.room);
      for (const s of room.students.values()) {
        s.room = undefined;
        send(s, { type: "room-closed", reason: "The teacher ended the session." });
        s.close();
      }
    } else if (room.students.delete(ws.id)) {
      send(room.teacher, { type: "student-left", id: ws.id });
    }
    ws.room = undefined;
  }

  function handle(ws, msg) {
    if (!ws.role) {
      if (msg.type === "create-room") {
        const token = ws.authToken;
        if (!hasValidToken(token)) {
          secLog("ws_auth_failed", { ip: ws.ip });
          return fail(ws, "auth");
        }
        if ([...rooms.values()].some((r) => r.token === token)) return fail(ws, "You already have an active room.");
        if (rooms.size >= 100) return fail(ws, "Server is full");
        let code;
        do code = Array.from({ length: 6 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");
        while (rooms.has(code));
        Object.assign(ws, { role: "teacher", room: code });
        rooms.set(code, { teacher: ws, token, students: new Map() });
        secLog("room_created", { code, ip: ws.ip });
        return send(ws, { type: "room-created", code });
      }
      if (msg.type === "join") {
        if (joinFails.blocked(ws.ip)) {
          secLog("join_rate_limited", { ip: ws.ip });
          return fail(ws, "Too many wrong codes. Wait a minute.");
        }
        const code = String(msg.code ?? "").toUpperCase();
        const room = rooms.get(code);
        if (!room) {
          joinFails.hit(ws.ip);
          return fail(ws, "Room not found. Check the code.");
        }
        if (!isText(msg.name, 40)) return fail(ws, "Enter your name (max 40 characters).");
        if (msg.consent !== true) return fail(ws, "Consent is required.");
        if (room.students.size >= MAX_STUDENTS) return fail(ws, "This room is full.");
        Object.assign(ws, { role: "student", room: code, id: randomUUID() });
        room.students.set(ws.id, ws);
        send(ws, { type: "joined", id: ws.id });
        return send(room.teacher, { type: "student-joined", id: ws.id, name: msg.name.trim() });
      }
      return fail(ws, "Not allowed");
    }

    const room = rooms.get(ws.room);
    if (!room) return;
    if (ws.role === "student") {
      if (msg.type === "signal") {
        const data = cleanSignal(msg.data);
        if (data) send(room.teacher, { type: "signal", from: ws.id, data });
      } else if (msg.type === "status" && ["sharing", "stopped", "hidden", "visible"].includes(msg.status)) {
        const surface = ["monitor", "window", "browser"].includes(msg.surface) ? msg.surface : undefined;
        send(room.teacher, { type: "status", from: ws.id, status: msg.status, surface });
      } else fail(ws, "Not allowed");
      return;
    }
    const target = room.students.get(msg.to);
    if (!target) return;
    if (msg.type === "signal") {
      const data = cleanSignal(msg.data);
      if (data) send(target, { type: "signal", data });
    } else if (msg.type === "command") {
      const command = cleanCommand(msg.command);
      if (command) send(target, { type: "command", command });
      else fail(ws, "Invalid command");
    } else if (msg.type === "kick") {
      send(target, { type: "room-closed", reason: "The teacher removed you from the session." });
      leave(target);
      target.close();
    }
  }

  wss.on("connection", (ws) => {
    ws.alive = true;
    let count = 0;
    const reset = setInterval(() => (count = 0), 10_000);
    const idle = setTimeout(() => !ws.role && ws.close(), 15_000);
    ws.on("pong", () => (ws.alive = true));
    ws.on("error", () => {});
    ws.on("message", (raw) => {
      if (++count > (ws.role === "teacher" ? 3000 : 300)) {
        secLog("ws_rate_limited", { role: ws.role ?? "anon", ip: ws.ip });
        return ws.close(1008, "rate limit");
      }
      let msg;
      try { msg = JSON.parse(raw); } catch { return ws.close(1003, "bad json"); }
      if (msg && typeof msg === "object") handle(ws, msg);
    });
    ws.on("close", () => {
      clearInterval(reset);
      clearTimeout(idle);
      const next = (perIp.get(ws.ip) ?? 1) - 1;
      if (next <= 0) perIp.delete(ws.ip);
      else perIp.set(ws.ip, next);
      leave(ws);
    });
  });

  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.alive) ws.terminate();
      else { ws.alive = false; ws.ping(); }
    }
  }, 30_000);
  server.on("close", () => clearInterval(heartbeat));

  return server;
}
