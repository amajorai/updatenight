import {
	TWO_STEP_CONFIRM,
	TWO_STEP_SETUP,
	TWO_STEP_SIGN_IN_AGAIN,
	type TwoStepMethod,
	type TwoStepRefusal,
} from "@updatenight/config/two-step";

// The API refuses an admin action with a TwoStepRefusal when the person has
// to confirm it is them. The refusal travels to the page as the error text of
// the server action: words to read, then the refusal in brackets, so every
// action that passes an error on also passes this on. An action that throws
// carries it as the digest of its error too: Next.js hides the message of an
// error in production, and leaves a digest that is already set alone.

const WORDS: Record<TwoStepRefusal["code"], string> = {
	[TWO_STEP_CONFIRM]: "Confirm it is you to go on",
	[TWO_STEP_SETUP]: "Set up two-step sign-in to open the admin pages",
	[TWO_STEP_SIGN_IN_AGAIN]: "Sign in again to add a sign-in method",
};

const METHODS: ReadonlySet<string> = new Set<TwoStepMethod>([
	"app",
	"passkey",
	"recovery",
]);

function isCode(value: unknown): value is TwoStepRefusal["code"] {
	return typeof value === "string" && Object.hasOwn(WORDS, value);
}

function knownMethods(value: unknown): TwoStepMethod[] {
	return Array.isArray(value)
		? value.filter((item): item is TwoStepMethod => METHODS.has(item))
		: [];
}

/** The refusal in the JSON of an API answer, or null for any other answer. */
export function twoStepRefusal(body: unknown): TwoStepRefusal | null {
	const { action, code, methods } = (body ?? {}) as Partial<
		Record<keyof TwoStepRefusal, unknown>
	>;
	if (!isCode(code)) {
		return null;
	}
	return {
		...(typeof action === "string" && action && { action }),
		code,
		error: WORDS[code],
		methods: knownMethods(methods),
	};
}

/** The refusal as the digest of an error: "CODE;action;app,recovery". */
export function refusalDigest(refusal: TwoStepRefusal): string {
	const action = encodeURIComponent(refusal.action ?? "");
	return `${refusal.code};${action};${(refusal.methods ?? []).join(",")}`;
}

/** The digest for an error made from this API answer, when it is a refusal. */
export function digestOf(body: unknown): string | undefined {
	const refusal = twoStepRefusal(body);
	return refusal ? refusalDigest(refusal) : undefined;
}

function refusalOfDigest(digest: string): TwoStepRefusal | null {
	const [code, action = "", methods = ""] = digest.split(";");
	return twoStepRefusal({
		action: decodeURIComponent(action),
		code,
		methods: methods.split(","),
	});
}

/** The error text for this API answer when it is a refusal, or null. */
export function refusalText(body: unknown): string | null {
	const refusal = twoStepRefusal(body);
	return refusal ? `${refusal.error} [${refusalDigest(refusal)}]` : null;
}

const IN_TEXT = /\[(TWO_STEP_[A-Z_]+;[^\]]*)\]$/;

/** The refusal in an error text, or null. */
export function refusalInText(text: unknown): TwoStepRefusal | null {
	const digest = typeof text === "string" && IN_TEXT.exec(text)?.[1];
	return digest ? refusalOfDigest(digest) : null;
}

/** The refusal a thrown error carries, or null. */
export function refusalOfError(error: unknown): TwoStepRefusal | null {
	const { digest, message } = (error ?? {}) as {
		digest?: unknown;
		message?: unknown;
	};
	return (
		(typeof digest === "string" && refusalOfDigest(digest)) ||
		refusalInText(message)
	);
}
