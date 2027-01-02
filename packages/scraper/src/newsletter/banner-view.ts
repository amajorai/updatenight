import type { IssueBanner } from "@updatenight/types/newsletter";

/** What readers and the admin get of a stored banner. */
export function issueBanner(banner: IssueBanner): IssueBanner {
	const { alt, height, url, width } = banner;
	return { alt, height, url, width };
}
