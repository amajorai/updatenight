import type {
	SubscriberPreferences,
	SubscriberStatus,
} from "@updatenight/types/newsletter";

/** Addresses we stopped sending to; the reader cannot turn them on again. */
const STOPPED: readonly SubscriberStatus[] = ["bounced", "complained"];

export function sendingStopped(status: SubscriberStatus): boolean {
	return STOPPED.includes(status);
}

/** A line on where a subscription stands, or null when it is active. */
export function subscriptionNote(
	preferences: Pick<SubscriberPreferences, "status">
): string | null {
	switch (preferences.status) {
		case "unsubscribed":
			return "You are unsubscribed. Turn a digest on and save to subscribe again.";
		case "pending":
			return "This address is not confirmed yet. Open the confirmation email to start getting the digest; the choices you save are kept.";
		case "bounced":
			return "Mail to this address could not be delivered, so we stopped sending to it.";
		case "complained":
			return "A digest to this address was marked as spam, so we stopped sending to it.";
		default:
			return null;
	}
}

/** True when a save turned an unsubscribed reader back on. */
export function resubscribed(
	before: SubscriberStatus | null,
	after: SubscriberStatus
): boolean {
	return before === "unsubscribed" && after !== "unsubscribed";
}

/**
 * What the switches show: what the reader gets now. An address that gets
 * nothing (not on the list, unsubscribed, stopped) shows both off, so
 * turning one on is a change the reader can save. A pending address shows
 * the choices kept for when it is confirmed. For You is there only when the
 * server offers it.
 */
export function effectiveCadences(
	preferences: Pick<
		SubscriberPreferences,
		"daily" | "forYou" | "status" | "weekly"
	> | null
): { daily: boolean; forYou?: boolean; weekly: boolean } {
	if (!preferences) {
		return { weekly: false, daily: false };
	}
	const { forYou } = preferences;
	if (
		preferences.status === "unsubscribed" ||
		sendingStopped(preferences.status)
	) {
		return {
			weekly: false,
			daily: false,
			...(forYou === undefined ? {} : { forYou: false }),
		};
	}
	return {
		weekly: preferences.weekly,
		daily: preferences.daily,
		...(forYou === undefined ? {} : { forYou }),
	};
}
