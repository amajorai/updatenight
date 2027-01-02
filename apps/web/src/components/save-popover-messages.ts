import type { SaveFailure } from "@/src/actions/save-actions";
import { withKeys } from "@/src/lib/shortcuts/list";

/**
 * What a screen reader calls the Save button. Without a name (a page that
 * does not give one) it still says what the button does.
 */
export function getSaveButtonLabel(saved: boolean, name?: string): string {
	if (saved) {
		return name ? `${name} saved, open options` : "Saved, open options";
	}
	return name ? `Save ${name}` : "Save";
}

/** The Save button for a screen reader, the mouse and the S key. */
export function saveButtonNames(saved: boolean, name?: string) {
	return {
		"aria-label": getSaveButtonLabel(saved, name),
		"data-key-action": "save",
		title: withKeys(saved ? "Saved" : "Save", "item.save"),
	};
}

export function getSavePopoverTitle(
	saved: boolean,
	error: SaveFailure | null
): string {
	if (saved) {
		return "Added to Saved";
	}
	return error === "removed" ? "No longer saved" : "Add to Saved";
}

export function getSavePopoverDescription(
	saved: boolean,
	error: SaveFailure | null
): string {
	if (saved) {
		return "Organise into folders";
	}
	if (error === "limit") {
		return "Save limit reached";
	}
	if (error === "offline") {
		return "You're offline";
	}
	if (error === "removed") {
		return "It was taken out of Saved";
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
	if (error === "removed") {
		return "This happened on another page or device. You can save it again.";
	}
	if (error === "unavailable") {
		return "The save request failed. Close this panel and try again.";
	}
	return "Sign in to keep components and other entries in Saved.";
}
