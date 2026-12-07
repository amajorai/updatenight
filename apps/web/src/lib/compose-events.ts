/** Asks the composer on the home feed to take the cursor. */
export const COMPOSE_EVENT = "un:compose";

/** The address of the composer: the Post button of the rail links to it. */
export const COMPOSE_ID = "compose";
export const COMPOSE_HREF = `/#${COMPOSE_ID}`;

export function requestCompose() {
	window.dispatchEvent(new Event(COMPOSE_EVENT));
}
