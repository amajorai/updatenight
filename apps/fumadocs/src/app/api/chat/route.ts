import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import {
  chatMessagePart,
  reserveChatStream,
} from "@updatenight/api/ai-stream-security";
import {
  checkAndConsumeQuota,
  getOrCreatePersonalOrg,
  getUserTier,
} from "@updatenight/api/quota";
import { auth } from "@updatenight/auth";
import { trustedMutation } from "@updatenight/config/security";
import {
  convertToModelMessages,
  stepCountIs,
  streamText,
  tool,
  type UIMessage,
} from "ai";
import { Document, type DocumentData } from "flexsearch";
import { z } from "zod";

import { source } from "@/lib/source";

interface CustomDocument extends DocumentData {
  url: string;
  title: string;
  description: string;
  content: string;
}

export type ChatUIMessage = UIMessage<
  never,
  {
    client: {
      location: string;
    };
  }
>;

const searchHistoryPart = z
  .object({
    type: z.literal("tool-search"),
    toolCallId: z.string().max(200),
    state: z.enum([
      "input-streaming",
      "input-available",
      "output-available",
      "output-error",
    ]),
    input: z
      .object({
        query: z.string().max(2000),
        limit: z.number().int().min(1).max(10).optional(),
      })
      .optional(),
    output: z.array(z.json()).max(10).optional(),
    errorText: z.string().max(2000).optional(),
    providerExecuted: z.boolean().optional(),
    callProviderMetadata: z
      .record(z.string(), z.record(z.string(), z.json()))
      .optional(),
    resultProviderMetadata: z
      .record(z.string(), z.record(z.string(), z.json()))
      .optional(),
  })
  .strict();
const docsChatInput = z
  .object({
    messages: z
      .array(
        z
          .object({
            id: z.string().max(200),
            role: z.enum(["user", "assistant"]),
            parts: z
              .array(
                z.union([
                  chatMessagePart,
                  z
                    .object({
                      type: z.literal("data-client"),
                      data: z
                        .object({ location: z.string().max(2000) })
                        .strict(),
                    })
                    .strict(),
                  searchHistoryPart,
                ]),
              )
              .min(1)
              .max(16),
          })
          .strict(),
      )
      .min(1)
      .max(32),
  })
  .passthrough()
  .refine(
    (body) => JSON.stringify(body.messages).length <= 64_000,
    "Chat history is too large",
  );

const searchServer = createSearchServer();

async function createSearchServer() {
  const search = new Document<CustomDocument>({
    document: {
      id: "url",
      index: ["title", "description", "content"],
      store: true,
    },
  });

  const docs = await chunkedAll(
    source.getPages().map(async (page) => {
      if (!("getText" in page.data)) return null;

      return {
        title: page.data.title,
        description: page.data.description,
        url: page.url,
        content: await page.data.getText("processed"),
      } as CustomDocument;
    }),
  );

  for (const doc of docs) {
    if (doc) search.add(doc);
  }

  return search;
}

async function chunkedAll<O>(promises: Promise<O>[]): Promise<O[]> {
  const SIZE = 50;
  const out: O[] = [];
  for (let i = 0; i < promises.length; i += SIZE) {
    out.push(...(await Promise.all(promises.slice(i, i + SIZE))));
  }
  return out;
}

const openrouter = createOpenRouter({
  apiKey: process.env.OPENROUTER_API_KEY,
});

/** System prompt, you can update it to provide more specific information */
const systemPrompt = [
  "You are an AI assistant for a documentation site.",
  "Use the `search` tool to retrieve relevant docs context before answering when needed.",
  "The `search` tool returns raw JSON results from documentation. Use those results to ground your answer and cite sources as markdown links using the document `url` field when available.",
  "If you cannot find the answer in search results, say you do not know and suggest a better search query.",
].join("\n");

export async function POST(req: Request) {
  if (!trustedMutation(req.headers, req.url, [process.env.CORS_ORIGIN ?? ""])) {
    return Response.json({ error: "Forbidden origin" }, { status: 403 });
  }
  // Without a provider key nothing can answer: say so before the session
  // and before a chat is taken from the quota.
  if (!process.env.OPENROUTER_API_KEY?.trim()) {
    return Response.json(
      {
        error: "AI chat is not available on this server.",
        reason: "chat_unavailable",
      },
      { status: 503 },
    );
  }
  const session = await auth.api.getSession({ headers: req.headers });
  if (!session?.user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const release = reserveChatStream(session.user.id);
  if (!release) {
    return Response.json({ error: "Chat capacity exhausted" }, { status: 429 });
  }
  let streaming = false;
  try {
    const reader = req.body?.getReader();
    if (!reader)
      return Response.json({ error: "Invalid chat history" }, { status: 400 });
    const signal = AbortSignal.any([req.signal, AbortSignal.timeout(30_000)]);
    const cancelRead = () => {
      void reader.cancel().catch(() => undefined);
    };
    signal.addEventListener("abort", cancelRead, { once: true });
    let text = "";
    let size = 0;
    const decoder = new TextDecoder();
    try {
      while (true) {
        if (signal.aborted) throw new Error("Chat request aborted");
        const chunk = await reader.read();
        if (chunk.done) break;
        size += chunk.value.byteLength;
        if (size > 128 * 1024) {
          await reader.cancel();
          return Response.json(
            { error: "Chat body too large" },
            { status: 413 },
          );
        }
        text += decoder.decode(chunk.value, { stream: true });
      }
      text += decoder.decode();
    } finally {
      signal.removeEventListener("abort", cancelRead);
      reader.releaseLock();
    }
    const parsed = docsChatInput.safeParse(JSON.parse(text));
    if (!parsed.success)
      return Response.json({ error: "Invalid chat history" }, { status: 400 });
    const { user } = session;
    const tier = await getUserTier(user.id);
    const orgId = await getOrCreatePersonalOrg(user.id, user.name, user.email);
    if (!(await checkAndConsumeQuota(orgId, tier, "chat"))) {
      return Response.json({ error: "quota_exceeded" }, { status: 429 });
    }

    const result = streamText({
      model: openrouter.chat(
        process.env.OPENROUTER_MODEL ?? "anthropic/claude-3.5-sonnet",
      ),
      stopWhen: stepCountIs(5),
      maxOutputTokens: 2048,
      abortSignal: signal,
      onFinish: release,
      onError: release,
      onAbort: release,
      tools: {
        search: searchTool,
      },
      messages: [
        { role: "system", content: systemPrompt },
        ...(await convertToModelMessages<ChatUIMessage>(
          parsed.data.messages as ChatUIMessage[],
          {
            convertDataPart(part) {
              if (part.type === "data-client")
                return {
                  type: "text",
                  text: `[Client Context: ${JSON.stringify(part.data)}]`,
                };
            },
          },
        )),
      ],
      toolChoice: "auto",
    });

    const response = result.toUIMessageStreamResponse();
    streaming = true;
    return response;
  } catch (error) {
    return Response.json(
      {
        error:
          error instanceof SyntaxError ? "Invalid chat history" : "Chat failed",
      },
      { status: error instanceof SyntaxError ? 400 : 500 },
    );
  } finally {
    if (!streaming) release();
  }
}

export type SearchTool = typeof searchTool;

const searchTool = tool({
  description: "Search the docs content and return raw JSON results.",
  inputSchema: z.object({
    query: z.string().max(2000),
    limit: z.number().int().min(1).max(10).default(10),
  }),
  async execute({ query, limit }) {
    const search = await searchServer;
    return await search.searchAsync(query, {
      limit,
      merge: true,
      enrich: true,
    });
  },
});
