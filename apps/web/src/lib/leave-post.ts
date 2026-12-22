import { sheetIds } from "@updatenight/ui/lib/back-step";

/** The parts of the browser's Navigation API used here; older ones lack it. */
interface NavigationSteps {
	currentEntry: { index: number } | null;
	entries: () => { url: string | null }[];
}

interface PageRouter {
	back: () => void;
	replace: (href: string) => void;
}

const SHEET_CHECK_MS = 50;
const SHEET_CHECKS = 20;

/**
 * Whether Back from a post that is gone lands on another page of the site.
 * Not on the post itself (its sort and its stats have steps of their own),
 * and not on the site the reader came from.
 */
export function backLeavesPost(
	steps: NavigationSteps | undefined,
	path: string
): boolean {
	const index = steps?.currentEntry?.index ?? -1;
	const before = index > 0 ? steps?.entries()[index - 1]?.url : null;
	if (!before) {
		return false;
	}
	const { pathname } = new URL(before);
	return pathname !== path && !pathname.startsWith(`${path}/`);
}

/**
 * Leaves the page of a post that was just deleted or reported: to the page
 * before, or to `above` when there is none.
 *
 * On phones the dialog's own Back step comes off the history a moment after
 * it closes (packages/ui/src/lib/back-step.ts). A page change in that moment
 * was undone by it, so this waits until the step is gone.
 */
export async function leavePost(
	router: PageRouter,
	{ above, path }: { above: string; path: string }
): Promise<void> {
	for (let check = 0; check < SHEET_CHECKS; check += 1) {
		if (sheetIds(window.history.state).length === 0) {
			break;
		}
		await new Promise((resolve) => setTimeout(resolve, SHEET_CHECK_MS));
	}
	const { navigation } = window as unknown as { navigation?: NavigationSteps };
	if (backLeavesPost(navigation, path)) {
		router.back();
		return;
	}
	router.replace(above);
}
