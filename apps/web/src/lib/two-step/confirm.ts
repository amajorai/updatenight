import type { TwoStepRefusal } from "@updatenight/config/two-step";
import { refusalInText, refusalOfError } from "./refusal";

// "Confirm it is you" for the browser. `confirmed(call)` runs a server
// action or a request; when the API asks for a second step it opens the one
// confirm dialog (components/two-step/two-step-host.tsx) and runs the call
// again after a yes. Do not put one `confirmed` inside another: the inner
// one would wait for the outer one.

export const NOT_CONFIRMED = "Not confirmed, so nothing was changed.";

/** The question the dialog shows, until it is settled. */
export interface TwoStepAsk {
	id: number;
	refusal: TwoStepRefusal;
	settle: (yes: boolean) => void;
}

const MAX_ASKS = 3;

let current: TwoStepAsk | null = null;
let asked = 0;
let confirmations = 0;
let line: Promise<unknown> = Promise.resolve();
const listeners = new Set<() => void>();

export function currentAsk(): TwoStepAsk | null {
	return current;
}

export function subscribeAsk(listener: () => void): () => void {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

function show(ask: TwoStepAsk | null) {
	current = ask;
	for (const listener of listeners) {
		listener();
	}
}

function ask(refusal: TwoStepRefusal): Promise<boolean> {
	// Without a dialog on the page nobody could answer.
	if (listeners.size === 0) {
		return Promise.resolve(false);
	}
	return new Promise((resolve) => {
		asked += 1;
		show({
			id: asked,
			refusal,
			settle: (yes) => {
				if (current?.refusal !== refusal) {
					return;
				}
				if (yes) {
					confirmations += 1;
				}
				show(null);
				resolve(yes);
			},
		});
	});
}

/** One question at a time: the next waits until the one before is settled. */
function inLine<T>(job: () => Promise<T>): Promise<T> {
	const next = line.then(job, job);
	line = next.catch(() => undefined);
	return next;
}

type Outcome<T> = {
	refusal: TwoStepRefusal | null;
	/** How many confirmations there were when the call started. */
	seen: number;
} & ({ error: unknown; failed: true } | { failed: false; value: T });

function refusalOfResult(result: unknown): TwoStepRefusal | null {
	const { error, ok } = (result ?? {}) as { error?: unknown; ok?: unknown };
	return ok === false ? refusalInText(error) : null;
}

async function attempt<T>(call: () => Promise<T>): Promise<Outcome<T>> {
	const seen = confirmations;
	try {
		const value = await call();
		return { failed: false, refusal: refusalOfResult(value), seen, value };
	} catch (error) {
		return { error, failed: true, refusal: refusalOfError(error), seen };
	}
}

function finish<T>(outcome: Outcome<T>): T {
	if (outcome.failed) {
		throw outcome.error;
	}
	return outcome.value;
}

/** The answer when the person closed the dialog. */
function declined<T>(outcome: Outcome<T>, refusal: TwoStepRefusal): T {
	const words =
		refusal.code === "TWO_STEP_CONFIRM" ? NOT_CONFIRMED : refusal.error;
	if (outcome.failed) {
		throw new Error(words);
	}
	return { ...outcome.value, error: words };
}

/**
 * Runs `call`, asks for the second step when the API wants one, and runs it
 * again. Without a yes it ends as the call would have failed: a result with
 * `ok: false`, or a thrown error, both with words to show.
 */
export async function confirmed<T>(call: () => Promise<T>): Promise<T> {
	let outcome = await attempt(call);
	for (let asks = 0; outcome.refusal && asks < MAX_ASKS; asks += 1) {
		const { refusal, seen } = outcome;
		if (refusal.action) {
			// The yes is good for this one action, so it is used before the next
			// question may come.
			const again = await inLine(async () =>
				(await ask(refusal)) ? attempt(call) : null
			);
			if (!again) {
				return declined(outcome, refusal);
			}
			outcome = again;
		} else {
			// Somebody may have said yes for another action meanwhile.
			const yes = await inLine(() =>
				confirmations === seen ? ask(refusal) : Promise.resolve(true)
			);
			if (!yes) {
				return declined(outcome, refusal);
			}
			outcome = await attempt(call);
		}
	}
	return outcome.refusal ? declined(outcome, outcome.refusal) : finish(outcome);
}

type AsyncCall = (...args: unknown[]) => Promise<unknown>;

/**
 * The same object of server actions, each of them asking for the second step
 * when the API wants one. Values that are no functions stay as they are.
 */
export function guardActions<T extends object>(actions: T): T {
	const guarded = Object.entries(actions).map(([name, value]) => {
		if (typeof value === "function") {
			const call = value as AsyncCall;
			return [
				name,
				(...args: unknown[]) => confirmed(async () => await call(...args)),
			];
		}
		return [
			name,
			value !== null && Object.getPrototypeOf(value) === Object.prototype
				? guardActions(value)
				: value,
		];
	});
	return Object.fromEntries(guarded) as T;
}
