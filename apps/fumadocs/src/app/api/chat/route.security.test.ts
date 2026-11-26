/// <reference types="bun" />
import { expect, mock, test } from "bun:test";

let signedIn = false;
let quota = true;
let providerCalls = 0;
let finishImmediately = true;
const completions: (() => void)[] = [];
mock.module("@/lib/source", () => ({ source: { getPages: () => [] } }));
mock.module("@updatenight/auth", () => ({
  auth: {
    api: {
      getSession: async () =>
        signedIn
          ? {
              user: {
                id: "docs-user",
                name: "User",
                email: "user@example.com",
              },
            }
          : null,
    },
  },
}));
mock.module("@updatenight/api/quota", () => ({
  getUserTier: async () => "free",
  getOrCreatePersonalOrg: async () => "docs-org",
  checkAndConsumeQuota: async () => quota,
}));
const actualAi = await import("ai");
mock.module("ai", () => ({
  ...actualAi,
  streamText: (options: {
    maxOutputTokens: number;
    abortSignal: AbortSignal;
    onFinish: () => void;
    messages: { role: string; content: unknown }[];
    tools: unknown;
  }) => {
    providerCalls++;
    expect(options.maxOutputTokens).toBe(2048);
    expect(options.abortSignal).toBeInstanceOf(AbortSignal);
    expect(options.messages[0]?.role).toBe("system");
    expect(options.tools).toHaveProperty("search");
    completions.push(options.onFinish);
    return {
      toUIMessageStreamResponse: () => {
        if (finishImmediately) options.onFinish();
        return new Response("stream");
      },
    };
  },
}));
const { POST } = await import("./route");
const valid = {
  messages: [
    {
      id: "test",
      role: "user",
      parts: [
        {
          type: "data-client",
          data: { location: "https://docs.example.com/guide" },
        },
        { type: "text", text: "How do I start?" },
      ],
    },
  ],
};
function request(body: unknown = valid, headers: Record<string, string> = {}) {
  return POST(
    new Request("https://docs.example.com/api/chat", {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    }),
  );
}
test("docs assistant gates anonymous, cross-origin, invalid, oversized and exhausted requests before provider calls", async () => {
  expect((await request()).status).toBe(401);
  signedIn = true;
  expect(
    (
      await request(valid, {
        Cookie: "session=test",
        Origin: "https://attacker.example",
      })
    ).status,
  ).toBe(403);
  expect((await request({ messages: [] })).status).toBe(400);
  expect(
    (
      await POST(
        new Request("https://docs.example.com/api/chat", {
          method: "POST",
          body: "{",
        }),
      )
    ).status,
  ).toBe(400);
  expect((await request({ text: "x".repeat(128 * 1024) })).status).toBe(413);
  quota = false;
  expect((await request()).status).toBe(429);
  expect(providerCalls).toBe(0);
  quota = true;
  expect(
    (
      await request(valid, {
        Cookie: "session=test",
        Origin: "https://docs.example.com",
      })
    ).status,
  ).toBe(200);
  expect(providerCalls).toBe(1);
});
test("docs streams share per-user admission and release without disabling search or client context", async () => {
  signedIn = true;
  finishImmediately = false;
  expect((await request()).status).toBe(200);
  expect((await request()).status).toBe(200);
  const before = providerCalls;
  expect((await request()).status).toBe(429);
  expect(providerCalls).toBe(before);
  for (const finish of completions) finish();
  finishImmediately = true;
  expect((await request()).status).toBe(200);
});

test("docs follow-ups retain completed bounded search history", async () => {
  signedIn = true;
  const before = providerCalls;
  const history = {
    messages: [
      valid.messages[0],
      {
        id: "reply",
        role: "assistant",
        parts: [
          { type: "step-start" },
          {
            type: "tool-search",
            toolCallId: "search-1",
            state: "output-available",
            input: { query: "setup", limit: 1 },
            output: [
              {
                id: "/docs/setup",
                doc: {
                  url: "/docs/setup",
                  title: "Setup",
                  content: "Install the client",
                },
              },
            ],
          },
          { type: "text", text: "Install the client." },
        ],
      },
      {
        id: "followup",
        role: "user",
        parts: [{ type: "text", text: "What next?" }],
      },
    ],
  };
  expect((await request(history)).status).toBe(200);
  expect(providerCalls).toBe(before + 1);
  history.messages[1]!.parts[1] = {
    type: "tool-dangerous",
    toolCallId: "other",
    state: "output-available",
  } as never;
  expect((await request(history)).status).toBe(400);
  expect(providerCalls).toBe(before + 1);
});
