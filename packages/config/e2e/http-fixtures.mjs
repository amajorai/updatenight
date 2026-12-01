// HTTP pieces shared by the fixture API servers of the end to end tests of
// both web apps (apps/web/e2e and apps/web-tanstack/e2e). Plain ESM, so the
// node test runner and Playwright load it without a build step.
//
// Import it as "@updatenight/config/e2e/http-fixtures".

// The parsed JSON body of a request, or undefined when it is not JSON.
export async function readJsonBody(request) {
	const chunks = [];
	for await (const chunk of request) {
		chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
	}
	try {
		return JSON.parse(Buffer.concat(chunks).toString("utf8"));
	} catch {
		return;
	}
}

// Reads and drops the body of a request, so the browser can finish an upload
// the fixture does not look at.
export async function drainBody(request) {
	for await (const _chunk of request) {
		// Nothing to keep.
	}
}

// The value of the cookie `name` in a Cookie header, or undefined.
export function cookieValue(cookieHeader, name) {
	return cookieHeader
		?.split(";")
		.map((part) => part.trim())
		.find((part) => part.startsWith(`${name}=`))
		?.slice(name.length + 1);
}

// Answers a chat request the way the AI SDK UI message stream does: one
// assistant message with the text `reply`, then the end of the stream.
export function sendChatStream(request, response, reply) {
	const chunks = [
		{ type: "start", messageId: "assistant-e2e" },
		{ type: "text-start", id: "text-e2e" },
		{ type: "text-delta", id: "text-e2e", delta: reply },
		{ type: "text-end", id: "text-e2e" },
		{ type: "finish", finishReason: "stop" },
	];
	const body = `${chunks
		.map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`)
		.join("")}data: [DONE]\n\n`;
	response.writeHead(200, {
		"Access-Control-Allow-Credentials": "true",
		"Access-Control-Allow-Origin": request.headers.origin ?? "*",
		"Cache-Control": "no-cache",
		"Content-Type": "text/event-stream",
		"X-Vercel-AI-UI-Message-Stream": "v1",
		Vary: "Origin",
	});
	response.end(body);
}
