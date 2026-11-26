import {
	createUIMessageStream,
	createUIMessageStreamResponse,
} from "../../apps/web/node_modules/ai/dist/index.mjs";

const port = 3000;
let requestCount = 0;

globalThis.Bun.serve({
	hostname: "127.0.0.1",
	port,
	async fetch(request) {
		const url = new URL(request.url);
		const origin = request.headers.get("origin");
		const corsHeaders = {
			"access-control-allow-credentials": "true",
			"access-control-allow-headers": "Content-Type",
			"access-control-allow-methods": "POST, OPTIONS",
			"access-control-allow-origin": origin ?? "http://localhost:3001",
			"access-control-max-age": "600",
		};

		if (url.pathname === "/health" && request.method === "GET") {
			return new Response("ready");
		}
		if (url.pathname === "/ai" && request.method === "OPTIONS") {
			return new Response(null, { headers: corsHeaders, status: 204 });
		}
		if (url.pathname !== "/ai" || request.method !== "POST") {
			return new Response("Not found", { status: 404 });
		}

		const body = await request.json();
		const messageCount =
			typeof body === "object" &&
			body !== null &&
			"messages" in body &&
			Array.isArray(body.messages)
				? body.messages.length
				: 0;
		requestCount += 1;
		console.log(
			JSON.stringify({ event: "mock_ai_request", messageCount, requestCount })
		);

		const textId = `mock-response-${requestCount}`;
		const stream = createUIMessageStream({
			execute: ({ writer }) => {
				writer.write({ type: "text-start", id: textId });
				writer.write({
					delta: `Local test response ${requestCount} completed.`,
					id: textId,
					type: "text-delta",
				});
				writer.write({ type: "text-end", id: textId });
			},
		});

		return createUIMessageStreamResponse({ headers: corsHeaders, stream });
	},
});

console.log(
	JSON.stringify({ event: "mock_ai_server_ready", hostname: "127.0.0.1", port })
);
