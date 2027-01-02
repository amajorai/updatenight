import { isFollowTopicKind } from "@updatenight/types";
import type { PendingAction } from "@/src/lib/pending-action";

/** What the site says about an action that waits for an account. */
export interface PendingActionCopy {
	/** The toast once it is done. */
	done: string;
	/** The toast when the server did not take it. */
	failed: string;
	/** What an account gives for it, under the title of the sign-up page. */
	offer: string;
}

const ITEM_WORD = { entry: "tool", news: "story", post: "post" } as const;

function followCopy({
	key,
	kind,
	name,
}: Extract<PendingAction, { do: "follow" }>): PendingActionCopy {
	const failed = "Could not follow. Press Follow again.";
	if (kind === "person") {
		return {
			done: `Following @${key}`,
			failed,
			offer: `Follow @${key} and see new posts in your Following feed.`,
		};
	}
	if (isFollowTopicKind(kind)) {
		const topic = name ?? "this topic";
		return {
			done: `Following ${topic}`,
			failed,
			offer: `Follow ${topic} and see what is new in your Following feed.`,
		};
	}
	const publisher = name ?? "this publisher";
	return {
		done: `Following ${publisher}`,
		failed,
		offer: `Follow ${publisher} and see new tools and news in your Following feed.`,
	};
}

/** The words for an action, on the sign-up page and after it. */
export function pendingActionCopy(action: PendingAction): PendingActionCopy {
	switch (action.do) {
		case "follow":
			return followCopy(action);
		case "like-item":
			return {
				done: "Liked",
				failed: "Could not save your like. Try again.",
				offer: `Like this ${ITEM_WORD[action.type]} and say what you think of it.`,
			};
		case "like-post":
			return {
				done: "Liked",
				failed: "Could not save your like. Try again.",
				offer: "Like this post, reply to it and follow who wrote it.",
			};
		case "message":
			return {
				done: "You are signed in. Write your message.",
				failed: "Could not open messages. Try again.",
				offer: `Message ${action.name ?? `@${action.handle}`} and read the answer here.`,
			};
		case "post":
			return {
				done: "You are signed in. Write your post.",
				failed: "Could not open the editor. Try again.",
				offer: "Post your progress and hear from people who build.",
			};
		case "react":
			return {
				done: "Reaction added",
				failed: "Could not save your reaction. Try again.",
				offer: "React to this post, reply to it and follow who wrote it.",
			};
		case "reply":
			return {
				done: "You are signed in. Write your reply.",
				failed: "Could not open the editor. Try again.",
				offer: action.to
					? `Reply to @${action.to.handle} and join the conversation.`
					: "Write your reply and join the conversation.",
			};
		case "save-entry":
			return {
				done: `Saved ${action.name ?? "to your library"}`,
				failed: "Could not save it. Try again.",
				offer: `Save ${action.name ?? "this tool"} and find it on every device.`,
			};
		case "save-item":
			return {
				done: `Saved this ${ITEM_WORD[action.type]}`,
				failed: `Could not save this ${ITEM_WORD[action.type]}. Try again.`,
				offer: `Save this ${ITEM_WORD[action.type]} and find it on every device.`,
			};
		case "vote":
			return {
				done: "Vote counted",
				failed: "Could not count your vote. Try again.",
				offer: "Vote for this launch. Each member has one vote.",
			};
		default:
			return {
				done: "You are signed in. Go on writing.",
				failed: "Could not open the editor. Try again.",
				offer: "Go on with what you were writing.",
			};
	}
}
