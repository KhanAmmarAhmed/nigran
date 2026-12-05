import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { createApp } from "./app.mjs";

try { process.loadEnvFile(fileURLToPath(new URL("../.env", import.meta.url))); } catch {}

let password = process.env.TEACHER_PASSWORD;
if (!password) {
  if (process.env.NODE_ENV === "production") {
    throw new Error("TEACHER_PASSWORD must be set in production");
  }
  password = randomBytes(12).toString("base64url");
  console.log(`\n  Temporary teacher password: ${password}\n`);
}
const port = Number(process.env.PORT) || 8787;
const trustProxy = process.env.TRUST_PROXY === "1";
const host = process.env.HOST || (trustProxy ? "127.0.0.1" : undefined);

let iceServers;
try {
  iceServers = JSON.parse(process.env.ICE_SERVERS || '[{"urls":"stun:stun.l.google.com:19302"}]');
} catch {
  throw new Error("ICE_SERVERS must be valid JSON");
}
if (!Array.isArray(iceServers)) throw new Error("ICE_SERVERS must be a JSON array");

if (trustProxy && !process.env.ALLOWED_ORIGIN) {
  console.warn("Warning: TRUST_PROXY=1 is set without ALLOWED_ORIGIN; set ALLOWED_ORIGIN in production.");
}

createApp({
  password,
  allowedOrigin: process.env.ALLOWED_ORIGIN,
  trustProxy,
  iceServers,
  distDir: fileURLToPath(new URL("../dist", import.meta.url)),
}).listen(port, host, () => console.log(`Nigraan server on http://${host ?? "localhost"}:${port}`));
