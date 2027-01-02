import { randomUUID } from "node:crypto";
import { type FollowTopicRef, followTopicPath } from "@updatenight/types";
import type { AlertType } from "@updatenight/types/alerts";
import { entryPagePath } from "@updatenight/types/entry-path";

/**
 * What became of one message. "skipped" means there was nothing to send,
 * for example because the member turned that kind off.
 */
export type SendOutcome = "failed" | "sent" | "skipped";

/**
 * What happened, as the alert code gets it. Every text in it comes from a
 * member or an issue and is escaped or cut where it is sent, never here.
 */
export type AlertEvent =
	| {
			type: "reply";
			actorName: string;
			/** The reply's text. */
			text: string;
			/** The reply's own post id. */
			postId: string;
	  }
	| {
			type: "reaction";
			actorName: string;
			emoji: string;
			/** What they reacted to. */
			on: "post" | "reply";
			postId: string;
			/** The text of that post. */
			text: string;
	  }
	| {
			type: "follow";
			actorName: string;
			/** The follower's public handle; null without a public profile. */
			actorHandle: string | null;
			/** The followed member's handle, for their followers list. */
			ownHandle: string;
	  }
	| {
			type: "following";
			actorName: string;
			text: string;
			postId: string;
	  }
	| {
			type: "job";
			companyName: string;
			/** Why the job fits the member, in words; the first one is shown. */
			reasons: string[];
			slug: string;
			title: string;
	  }
	| {
			type: "topic";
			/** How many things came out. */
			count: number;
			/** YYYY-MM-DD */
			day: string;
			/** The topics the member gets a summary of. */
			topics: FollowTopicRef[];
	  }
	| {
			type: "request";
			/** The entry an approval created; null when it was not added. */
			entry: { kind: string; slug: string } | null;
			name: string;
			/** Why it was not added. */
			reason: string;
			requestId: string;
	  }
	| {
			type: "digest";
			subject: string;
			slug: string;
	  };

/** One alert, ready for any channel. */
export interface AlertMessage {
	body: string;
	/** A path on the web app, starting with "/". */
	path: string;
	/** Alerts with the same tag replace each other in the browser. */
	tag: string;
	title: string;
	type: AlertType;
}

const SNIPPET_MAX = 140;
const NAME_MAX = 60;
const SPACES = /\s+/g;

/** One line of at most `max` characters, with "..." when it was cut. */
export function snippet(text: string, max: number = SNIPPET_MAX): string {
	const line = text.replace(SPACES, " ").trim();
	if (line.length <= max) {
		return line;
	}
	return `${line.slice(0, max - 3).trimEnd()}...`;
}

export function nameOf(name: string): string {
	return snippet(name, NAME_MAX) || "Someone";
}

/** The answer to a tool request: its new page, or why there is none. */
function requestAlert(
	event: Extract<AlertEvent, { type: "request" }>
): AlertMessage {
	const { entry, reason, requestId } = event;
	const name = snippet(event.name, NAME_MAX) || "Your tool";
	return {
		body: entry
			? "Your request was approved. See its page and get the badge."
			: snippet(reason),
		path: (entry && entryPagePath(entry)) ?? "/account/requests",
		tag: `request-${requestId}`,
		title: entry ? `${name} is in the directory` : `${name} was not added`,
		type: "request",
	};
}

export function buildAlert(event: AlertEvent): AlertMessage {
	switch (event.type) {
		case "reply": {
			const path = `/posts/${encodeURIComponent(event.postId)}`;
			return {
				body: snippet(event.text),
				path,
				tag: `reply-${event.postId}`,
				title: `${nameOf(event.actorName)} replied to you`,
				type: "reply",
			};
		}
		case "reaction": {
			return {
				body: snippet(event.text),
				path: `/posts/${encodeURIComponent(event.postId)}`,
				tag: `reaction-${event.postId}`,
				title: `${nameOf(event.actorName)} reacted ${event.emoji} to your ${event.on}`,
				type: "reaction",
			};
		}
		case "follow": {
			const path = event.actorHandle
				? `/people/${encodeURIComponent(event.actorHandle)}`
				: `/people/${encodeURIComponent(event.ownHandle)}/followers`;
			return {
				body: "See who follows you on Update Night.",
				path,
				// Without a public profile the tag must not name the follower, and
				// two such followers must not replace each other.
				tag: `follow-${event.actorHandle ?? randomUUID()}`,
				title: `${nameOf(event.actorName)} followed you`,
				type: "follow",
			};
		}
		case "following": {
			const path = `/posts/${encodeURIComponent(event.postId)}`;
			return {
				body: snippet(event.text),
				path,
				tag: `post-${event.postId}`,
				title: `${nameOf(event.actorName)} posted`,
				type: "following",
			};
		}
		case "job": {
			const job = `${event.title} at ${event.companyName}.`;
			return {
				body: snippet(`${job} ${event.reasons[0] ?? ""}`),
				path: `/jobs/${encodeURIComponent(event.slug)}`,
				tag: `job-${event.slug}`,
				title: "A new job fits you",
				type: "job",
			};
		}
		case "topic": {
			const [first, ...others] = event.topics;
			const only = others.length === 0 ? first : undefined;
			return {
				body: only
					? "See what came out in the last day."
					: snippet(event.topics.map((topic) => topic.name).join(", ")),
				path: only ? followTopicPath(only.kind, only.key) : "/?sort=following",
				tag: `topics-${event.day}`,
				title: `${event.count} new in ${only?.name ?? "your topics"}`,
				type: "topic",
			};
		}
		case "request": {
			return requestAlert(event);
		}
		default: {
			const path = `/newsletter/${encodeURIComponent(event.slug)}`;
			return {
				body: snippet(event.subject),
				path,
				tag: `digest-${event.slug}`,
				title: "A new Update Night digest is out",
				type: "digest",
			};
		}
	}
}

/** The full web address of an alert. */
export function alertUrl(message: AlertMessage, siteUrl: string): string {
	return `${siteUrl}${message.path}`;
}
