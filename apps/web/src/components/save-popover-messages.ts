import type { SaveFailure } from "@/src/actions/save-actions";

export function getSavePopoverDescription(
	saved: boolean,
	isPro: boolean,
	error: SaveFailure | null
): string {
	if (saved) {
		if (isPro) {
			return "Organise into folders";
		}
		return "Upgrade to organise into folders";
	}
	if (error === "limit") {
		return "Save limit reached";
	}
	if (error === "offline") {
		return "You're offline";
	}
	if (error === "unavailable") {
		return "Could not save this item";
	}
	return "Sign in to keep this item";
}

export function getSaveErrorMessage(error: SaveFailure | null): string {
	if (error === "limit") {
		return "Your plan has reached its save limit. Upgrade to save more items.";
	}
	if (error === "offline") {
		return "This device can not keep the change for later. Sign in once with a connection, then saves made offline are kept and synced.";
	}
	if (error === "unavailable") {
		return "The save request failed. Close this panel and try again.";
	}
	return "Sign in to keep components and other entries in your library.";
}
