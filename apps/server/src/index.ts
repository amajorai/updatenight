import { serve } from "bun";
import app from "./app.ts";
import { stopOnSignal } from "./stop-server.ts";

// Started here and not through a default export: the stop needs its handle.
// The port comes from PORT, else 3000.
const server = serve({ fetch: app.fetch });
console.info(`[server] listening on ${server.url}`);
stopOnSignal(server);
