import {
	linkNames,
	NAME_LINKS_PART,
	type NamedLink,
	namedLinks,
	parseNameLinks,
	writtenLinks,
} from "@updatenight/types/agent-links";
import { isStepPart, TASK_TOOL } from "./agent-steps-data";

interface MessageLike {
	parts: unknown[];
	role: string;
}

type Part = Record<string, unknown> & { type: string };

const isPart = (value: unknown): value is Part =>
	typeof value === "object" &&
	value !== null &&
	typeof (value as { type?: unknown }).type === "string";

/** The names with a page that one part of an answer brought. */
function linksOf(part: unknown): NamedLink[] {
	if (!isPart(part)) {
		return [];
	}
	if (part.type === NAME_LINKS_PART) {
		return parseNameLinks(part.data);
	}
	if (part.type === TASK_TOOL) {
		const result = (part.output as { result?: unknown } | undefined)?.result;
		return typeof result === "string" ? writtenLinks(result) : [];
	}
	return isStepPart(part.type) ? namedLinks(part.output) : [];
}

function withLinks<M extends MessageLike>(message: M, links: NamedLink[]): M {
	const used = new Set<string>();
	let changed = false;
	const parts = message.parts.map((part) => {
		if (!(isPart(part) && part.type === "text")) {
			return part;
		}
		const before = typeof part.text === "string" ? part.text : "";
		const text = linkNames(before, links, used);
		changed ||= text !== before;
		return text === before ? part : { ...part, text };
	});
	return changed ? { ...message, parts } : message;
}

/**
 * The chat with the names in its answers linked to their pages, from what
 * the lookups up to that answer returned. An answer that did not change
 * keeps its object from the last call, so only the growing one draws again.
 */
export function nameLinker() {
	const found = new WeakMap<object, NamedLink[]>();
	const done = new WeakMap<object, { known: string; message: unknown }>();
	return <M extends MessageLike>(messages: M[]): M[] => {
		let links: NamedLink[] = [];
		let known = "";
		return messages.map((message) => {
			if (message.role !== "assistant") {
				return message;
			}
			let own = found.get(message);
			if (!own) {
				own = message.parts.flatMap(linksOf);
				found.set(message, own);
			}
			if (own.length > 0) {
				links = [...links, ...own];
				known += own.map(({ href, name }) => `${name} ${href}\n`).join("");
			}
			const last = done.get(message);
			if (last?.known === known) {
				return last.message as M;
			}
			const linked = withLinks(message, links);
			done.set(message, { known, message: linked });
			return linked;
		});
	};
}
