// Fetch an entry's logo for a share image, safely. takumi can fetch a remote
// <img> by itself, but then a slow or broken logo host delays or breaks the
// whole card. This fetches with a short timeout from known hosts only and
// returns a data URI, or nothing, in which case the card shows the monogram.

/** Hosts a logo may come from. Add the app's own image storage host. */
export const OG_LOGO_HOSTS = ["github.com", "avatars.githubusercontent.com"];

const MAX_BYTES = 400_000;
const TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];

export async function loadOgLogo(
	url: string | undefined,
	hosts: string[] = OG_LOGO_HOSTS
): Promise<string | undefined> {
	if (!url) {
		return;
	}
	let target: URL;
	try {
		target = new URL(url);
	} catch {
		return;
	}
	if (target.protocol !== "https:" || !hosts.includes(target.hostname)) {
		return;
	}
	try {
		const res = await fetch(target, { signal: AbortSignal.timeout(1500) });
		// A redirect may only end on an allowed host too (github.com/<user>.png
		// goes to avatars.githubusercontent.com).
		const final = new URL(res.url || target.toString());
		if (final.protocol !== "https:" || !hosts.includes(final.hostname)) {
			return;
		}
		const type = res.headers.get("content-type")?.split(";")[0]?.trim() ?? "";
		if (!(res.ok && TYPES.includes(type))) {
			return;
		}
		const bytes = Buffer.from(await res.arrayBuffer());
		if (bytes.length === 0 || bytes.length > MAX_BYTES) {
			return;
		}
		return `data:${type};base64,${bytes.toString("base64")}`;
	} catch {
		return;
	}
}
