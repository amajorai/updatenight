import { createLiveState, useLiveState } from "@/src/lib/live-state";
import type { PendingAction } from "@/src/lib/pending-action";

/**
 * The actions that only open something the person writes in (a message, a
 * post, a reply). Nothing is sent for them: the part of the page that has the
 * box takes the action over once it is there.
 */
export type OpenAction = Extract<
	PendingAction,
	{ do: "message" | "post" | "reply" | "write" }
>;

interface Offer {
	action: OpenAction;
	at: number;
	pathname: string;
}

/** A box that shows up later than this opens by itself no more. */
const OFFER_MS = 15_000;
const SLOT = "now";

const offers = createLiveState<Offer | null>();

export function isOpenAction(action: PendingAction): action is OpenAction {
	return (
		action.do === "message" ||
		action.do === "post" ||
		action.do === "reply" ||
		action.do === "write"
	);
}

/** Offers an action to the box on this page that it belongs to. */
export function offerOpen(
	action: OpenAction,
	pathname: string,
	now = Date.now()
): void {
	offers.set(SLOT, { action, at: now, pathname });
}

/** Takes the offer if `wants` it, once. */
export function takeOpen<T extends OpenAction>(
	wants: (action: OpenAction) => action is T,
	pathname: string,
	now = Date.now()
): T | null {
	const offer = offers.get(SLOT);
	if (!(offer && wants(offer.action))) {
		return null;
	}
	offers.set(SLOT, null);
	return offer.pathname === pathname && now - offer.at <= OFFER_MS
		? offer.action
		: null;
}

/** Whether something is offered, so a box can look when it is ready. */
export function useOpenOffer(): boolean {
	return Boolean(useLiveState(offers, SLOT));
}
