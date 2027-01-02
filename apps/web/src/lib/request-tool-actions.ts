import { entryPagePath } from "@updatenight/types/entry-path";
import { apiBase } from "./api-base";
import { noteAction } from "./sign-up-events";

export async function fetchOgPreview(url: string): Promise<{
	ogTitle: string | null;
	ogDescription: string | null;
	ogImage: string | null;
}> {
	try {
		const res = await fetch(`${apiBase()}/api/tool-requests/og-preview`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			credentials: "include",
			body: JSON.stringify({ url }),
		});
		if (!res.ok) {
			return { ogTitle: null, ogDescription: null, ogImage: null };
		}
		return res.json() as Promise<{
			ogTitle: string | null;
			ogDescription: string | null;
			ogImage: string | null;
		}>;
	} catch {
		return { ogTitle: null, ogDescription: null, ogImage: null };
	}
}

/** A request the API turned down, as the dialog shows it. */
export interface ToolRequestRefusal {
	entry?: { href: string; name: string };
	refused: string;
}

const REFUSAL_STATUSES = new Set([400, 401, 409, 429]);

/** The plain answer to a refused submit, or null for any other failure. */
export function refusalOf(
	status: number,
	body: unknown
): ToolRequestRefusal | null {
	if (status === 401) {
		return { refused: "Sign in to send a request." };
	}
	if (!REFUSAL_STATUSES.has(status)) {
		return null;
	}
	const answer = (body ?? {}) as {
		entry?: { kind?: unknown; name?: unknown; slug?: unknown };
		error?: unknown;
	};
	if (status === 400) {
		return { refused: "Check the link and the note, then send it again." };
	}
	if (typeof answer.error !== "string" || !answer.error) {
		return null;
	}
	const { entry } = answer;
	const href =
		entry && typeof entry.kind === "string" && typeof entry.slug === "string"
			? entryPagePath({ kind: entry.kind, slug: entry.slug })
			: null;
	return href && typeof entry?.name === "string"
		? { refused: answer.error, entry: { href, name: entry.name } }
		: { refused: answer.error };
}

/**
 * Sends a directory request. Answers a refusal when the link is listed,
 * waits for review already or the sender is over the limit; throws on
 * anything else.
 */
export async function submitToolRequest(data: {
	url: string;
	kind?: "mcp" | "skill" | "tool";
	name?: string;
	ogTitle?: string | null;
	ogDescription?: string | null;
	ogImage?: string | null;
	note?: string;
}): Promise<ToolRequestRefusal | null> {
	const path = "/api/tool-requests";
	const res = await fetch(`${apiBase()}${path}`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		credentials: "include",
		body: JSON.stringify(data),
	});
	if (res.ok) {
		noteAction("POST", path);
		return null;
	}
	const body: unknown = await res.json().catch(() => null);
	const refusal = refusalOf(res.status, body);
	if (!refusal) {
		throw new Error("Tool request could not be saved");
	}
	return refusal;
}
