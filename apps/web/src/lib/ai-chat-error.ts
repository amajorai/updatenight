/**
 * What the AI chat page says when a request fails. The chat transport puts the
 * server's raw answer body in `error.message` (for example
 * `{"error":"unauthorized"}`); a visitor must never see that. Each known
 * answer of the /ai route gets a plain sentence, anything else a general one.
 */
export interface ChatErrorView {
	message: string;
	/** True when signing in fixes it: the page offers a sign-in link. */
	signIn: boolean;
}

export const CHAT_SIGN_IN_MESSAGE =
	"Sign in to use AI chat. It's free with an Update Night account.";
export const CHAT_QUOTA_MESSAGE =
	"You've used all your AI chat messages for now. Try again later.";
export const CHAT_BUSY_MESSAGE =
	"AI chat is busy finishing another answer for you. Try again in a moment.";
export const CHAT_UNAVAILABLE_MESSAGE =
	"AI chat isn't available right now. Try again later.";
export const CHAT_INVALID_MESSAGE =
	"That message couldn't be sent. Try a shorter message.";
export const CHAT_PICTURES_MESSAGE =
	"Those pictures couldn't be sent. Start a new message and add them again.";
export const CHAT_PICTURES_OFF_MESSAGE =
	"Pictures can't be sent right now. Ask without them.";
export const CHAT_NETWORK_MESSAGE =
	"Couldn't reach AI chat. Check your connection and try again.";
export const CHAT_GENERAL_MESSAGE =
	"AI chat hit a problem. Try again in a moment.";

const NETWORK_FAILURES = [
	"failed to fetch",
	"load failed",
	"networkerror",
	"network request failed",
];

function answerBody(raw: string): { error?: unknown; reason?: unknown } | null {
	try {
		const parsed: unknown = JSON.parse(raw);
		return parsed && typeof parsed === "object"
			? (parsed as { error?: unknown; reason?: unknown })
			: null;
	} catch {
		return null;
	}
}

export function describeChatError(error: Error): ChatErrorView {
	const raw = (error.message ?? "").trim();
	const body = answerBody(raw);
	if (!body) {
		const lower = raw.toLowerCase();
		const network = NETWORK_FAILURES.some((needle) => lower.includes(needle));
		return {
			message: network ? CHAT_NETWORK_MESSAGE : CHAT_GENERAL_MESSAGE,
			signIn: false,
		};
	}
	const code = typeof body.error === "string" ? body.error : "";
	if (code.toLowerCase() === "unauthorized") {
		return { message: CHAT_SIGN_IN_MESSAGE, signIn: true };
	}
	if (code === "quota_exceeded") {
		return { message: CHAT_QUOTA_MESSAGE, signIn: false };
	}
	if (code === "invalid_pictures") {
		return { message: CHAT_PICTURES_MESSAGE, signIn: false };
	}
	if (code === "pictures_unavailable") {
		return { message: CHAT_PICTURES_OFF_MESSAGE, signIn: false };
	}
	if (code === "Chat capacity exhausted") {
		return { message: CHAT_BUSY_MESSAGE, signIn: false };
	}
	if (body.reason === "chat_unavailable") {
		return { message: CHAT_UNAVAILABLE_MESSAGE, signIn: false };
	}
	if (
		code === "invalid_request" ||
		code === "invalid_messages" ||
		code === "Chat body too large"
	) {
		return { message: CHAT_INVALID_MESSAGE, signIn: false };
	}
	return { message: CHAT_GENERAL_MESSAGE, signIn: false };
}
