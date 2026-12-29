const FULL = new Intl.NumberFormat("en");

/**
 * What a screen reader calls a Like button: "Like" with no likes, else
 * "Like, 3 likes". Whether the viewer likes it is in `aria-pressed`, so the
 * name never turns into "Unlike".
 */
export function likeLabel(count: number): string {
	if (count <= 0) {
		return "Like";
	}
	return `Like, ${FULL.format(count)} ${count === 1 ? "like" : "likes"}`;
}
