// Asking Update Night to list a tool, skill or MCP: POST /api/tool-requests,
// the same request the web's submit form sends. A person reviews it.

import { API_BASE } from "./config";
import { keepSending } from "./keep-sending";
import { getToken } from "./storage";

/** How long to wait for an answer before it counts as failed. */
const TIMEOUT_MS = 20_000;

export type RequestKind = "tool" | "skill" | "mcp";

export const REQUEST_KINDS: { value: RequestKind; label: string }[] = [
	{ value: "tool", label: "Tool" },
	{ value: "skill", label: "Skill" },
	{ value: "mcp", label: "MCP server" },
];

export interface ToolRequestInput {
	url: string;
	name: string;
	kind: RequestKind;
	note: string;
	ogTitle: string | null;
	ogDescription: string | null;
	ogImage: string | null;
}

export interface ListedEntry {
	entryId: string;
	kind: string;
	name: string;
	slug: string;
}

export type ToolRequestResult =
	| { status: "sent" }
	| { status: "listed"; entry: ListedEntry | null }
	| { status: "requested"; message: string }
	| { status: "signed-out" }
	| { status: "limited"; message: string }
	| { status: "invalid"; message: string }
	| { status: "offline" }
	| { status: "failed"; message: string };

function webUrlOrNull(value: string | null | undefined): string | null {
	if (!value) return null;
	try {
		const url = new URL(value);
		return url.protocol === "https:" || url.protocol === "http:" ? url.href.slice(0, 2048) : null;
	} catch {
		return null;
	}
}

/** The body the API takes, cut to its limits. */
export function toolRequestBody(input: ToolRequestInput) {
	const note = input.note.trim().slice(0, 1000);
	const name = input.name.trim().slice(0, 80);
	return {
		url: input.url,
		kind: input.kind,
		...(name ? { name } : {}),
		...(note ? { note } : {}),
		ogTitle: input.ogTitle ? input.ogTitle.slice(0, 300) : null,
		ogDescription: input.ogDescription ? input.ogDescription.slice(0, 2000) : null,
		ogImage: webUrlOrNull(input.ogImage),
	};
}

/** Reads the answer of POST /api/tool-requests. */
export function readToolRequestAnswer(status: number, body: unknown): ToolRequestResult {
	const data = (typeof body === "object" && body !== null ? body : {}) as {
		error?: unknown;
		reason?: unknown;
		entry?: unknown;
	};
	const message = typeof data.error === "string" ? data.error : "";
	if (status === 201 || status === 200) return { status: "sent" };
	if (status === 401) return { status: "signed-out" };
	if (status === 409 && data.reason === "listed") {
		const entry = data.entry as Partial<ListedEntry> | undefined;
		const valid = entry && typeof entry.slug === "string" && typeof entry.kind === "string";
		return {
			status: "listed",
			entry: valid
				? { entryId: String(entry.entryId ?? ""), kind: entry.kind!, name: String(entry.name ?? ""), slug: entry.slug! }
				: null,
		};
	}
	if (status === 409) {
		return { status: "requested", message: message || "This link is already waiting for review." };
	}
	if (status === 429) {
		return { status: "limited", message: message || "Too many requests for now. Try again later." };
	}
	if (status === 400) {
		return { status: "invalid", message: "This page address can't be sent. Only web pages can be suggested." };
	}
	return { status: "failed", message: `Update Night did not take the request (${status}). Try again.` };
}

export async function sendToolRequest(input: ToolRequestInput): Promise<ToolRequestResult> {
	const token = await getToken();
	if (!token) return { status: "signed-out" };
	const body = JSON.stringify(toolRequestBody(input));
	let res: Response;
	try {
		res = await fetch(`${API_BASE}/api/tool-requests`, {
			method: "POST",
			headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
			body,
			...keepSending(body),
			signal: AbortSignal.timeout(TIMEOUT_MS),
		});
	} catch {
		return { status: "offline" };
	}
	return readToolRequestAnswer(res.status, await res.json().catch(() => null));
}

/** A first guess at the kind, from the address. The person can change it. */
export function guessKind(url: string): RequestKind {
	const lower = url.toLowerCase();
	if (/(^|[^a-z])mcp([^a-z]|$)|model-context-protocol|mcp-server/.test(lower)) return "mcp";
	if (/(^|[^a-z])skills?([^a-z]|$)/.test(lower)) return "skill";
	return "tool";
}
