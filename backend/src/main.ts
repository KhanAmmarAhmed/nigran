import { createBackendServer } from "./app.js";

const port = Number(process.env.BACKEND_PORT ?? process.env.PORT ?? 8787);
const host = process.env.HOST ?? "127.0.0.1";

const server = createBackendServer();
server.listen(port, host, () => {
  console.log(`Nigraan backend listening on http://${host}:${port}`);
});

