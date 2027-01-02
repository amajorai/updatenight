import type { PageResult } from "@updatenight/types";
import { loadOpenCommunityPaths } from "./community-sections-data";
import { publicApiUrl } from "./public-api";
import { SECURITY_PATH } from "./security";

/**
 * Whether the security incidents page has something to show. The footer is on
 * every page, so the answer is kept for a minute in this server process and
 * the read gives up after a short wait, as for the community sections
 * (community-sections-data.ts). When the API cannot answer, the last answer
 * stands; with none yet, the page is not linked.
 */
const KEEP_MS = 60_000;
const WAIT_MS = 1500;

let known: { at: number; open: boolean } | null = null;
let pending: Promise<boolean> | null = null;

/** The API's answer, or null when it gives none. */
async function askApi(): Promise<boolean | null> {
	const url = publicApiUrl("/api/security-advisories");
	if (!url) {
		return null;
	}
	try {
		const res = await fetch(url, {
			cache: "no-store",
			signal: AbortSignal.timeout(WAIT_MS),
		});
		if (!res.ok) {
			return null;
		}
		const { total } = (await res.json()) as Partial<PageResult<unknown>>;
		return typeof total === "number" ? total > 0 : null;
	} catch {
		return null;
	}
}

async function isSecurityOpen(): Promise<boolean> {
	if (known && Date.now() - known.at < KEEP_MS) {
		return known.open;
	}
	pending ??= askApi()
		.then((open) => {
			known = { at: Date.now(), open: open ?? known?.open ?? false };
			return known.open;
		})
		.finally(() => {
			pending = null;
		});
	return await pending;
}

/** Forgets the kept answer. For tests. */
export function resetSecurityOpen(): void {
	known = null;
	pending = null;
}

/**
 * The pages that are only linked once they have something to show, and have
 * it now: the open community sections and the security incidents.
 */
export async function loadOpenNavPaths(): Promise<string[]> {
	const [community, security] = await Promise.all([
		loadOpenCommunityPaths(),
		isSecurityOpen(),
	]);
	return security ? [...community, SECURITY_PATH] : community;
}
