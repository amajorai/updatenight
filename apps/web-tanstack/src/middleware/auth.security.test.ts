import { expect, mock, test } from "bun:test";
import { readFile } from "node:fs/promises";
type Handler = (input: { request?: Request; context?: unknown; next: (value?: unknown) => unknown }) => Promise<unknown>;
const callbacks: Handler[] = [];
mock.module("@tanstack/react-start", () => ({ createMiddleware: () => ({ middleware() { return this; }, server(handler: Handler) { callbacks.push(handler); return handler; } }) }));
let session: { user: { role: string } } | null = null;
mock.module("@/lib/auth-client", () => ({ authClient: { getSession: () => Promise.resolve({ data: session }) } }));
await import("./auth");
test("anonymous and non-admin RPCs are denied; admin continues and cookie mutations require a trusted origin", async () => {
  const authenticate = callbacks[0]!; const authorize = callbacks[1]!;
  let reached = 0;
  const next = () => { reached++; return Promise.resolve("allowed"); };
  for (const value of [null, { user: { role: "user" } }, { user: { role: "editor" } }]) {
    await expect(authorize({ context: { session: value }, next })).rejects.toThrow("Forbidden");
  }
  expect(reached).toBe(0);
  expect(await authorize({ context: { session: { user: { role: "admin" } } }, next })).toBe("allowed");
  session = { user: { role: "admin" } };
  await expect(authenticate({ request: new Request("https://site.test/rpc", { method: "POST", headers: { cookie: "session=x", authorization: "Bearer dummy", origin: "https://attacker.test" } }), next })).rejects.toThrow("Untrusted origin");
  expect(reached).toBe(1);
  await authenticate({ request: new Request("https://site.test/rpc", { method: "POST", headers: { cookie: "session=x", origin: "https://site.test" } }), next });
  expect(reached).toBe(2);
});
test("all catalog/admin data RPC aliases install the admin middleware before their handler", async () => {
  for (const name of ["brands", "index", "sponsorships", "entries", "news", "scrape"]) {
    const source = await readFile(new URL(`../routes/admin.${name}.tsx`, import.meta.url), "utf8");
    const calls = source.split("createServerFn({").slice(1);
    expect(calls.length).toBeGreaterThan(0);
    for (const call of calls) expect(call.split(".handler(")[0]).toContain(".middleware([adminMiddleware])");
  }
});
