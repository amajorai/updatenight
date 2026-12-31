// A page can lose a style file on the way (#458): the browser then shows it
// without that file until the reader loads it again, and never asks a second
// time by itself. This asks once more, under an address of its own so that no
// stored bad answer comes back, and puts the file where it belongs. Nothing
// the reader typed is lost, as a reload would do.
//
// Part of the inline script of every page (stale-code-guard.ts), so each
// function here uses nothing outside its own body and its arguments.

/** What this uses of a page's link to a style file. */
export interface StyleLink {
	after: (next: StyleLink) => void;
	cloneNode: () => StyleLink;
	href: string;
	rel: string;
	sheet: CSSStyleSheet | null;
}

export interface StylesPage {
	querySelectorAll: (selector: string) => ArrayLike<StyleLink>;
}

export interface StyleMender {
	/** Asks for the file once more; false when that was done already. */
	mend: (link: StyleLink) => boolean;
	/** Mends every style file that the page asked for and does not have. */
	mendAll: (page: StylesPage) => void;
}

export function styleMender(
	origin: string,
	isBuilt: (url: string, origin: string) => boolean,
	isMissing: (link: StyleLink, origin: string) => boolean
): StyleMender {
	// Both addresses of each file: the first one, and that of the second try.
	const tried: string[] = [];
	const mend = (link: StyleLink) => {
		const { href } = link;
		if (
			link.rel !== "stylesheet" ||
			tried.includes(href) ||
			!isBuilt(href, origin)
		) {
			return false;
		}
		const again = link.cloneNode();
		const address = new URL(href);
		address.searchParams.set("again", "1");
		again.href = address.href;
		tried.push(href, again.href);
		// Right behind the lost one: the order decides which rule wins.
		link.after(again);
		return true;
	};
	return {
		mend,
		mendAll: (page) => {
			for (const link of Array.from(
				page.querySelectorAll('link[rel="stylesheet"]')
			)) {
				if (isMissing(link, origin)) {
					mend(link);
				}
			}
		},
	};
}
