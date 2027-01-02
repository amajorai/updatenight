import { readFileSync } from "node:fs";
import { join } from "node:path";
import { CJK_FAMILY, CJK_LETTER } from "@updatenight/carousel/night/theme";
import { isValidElement } from "react";

// The share cards' own fonts have no Chinese, Japanese or Korean letters. A
// card with such text also gets the font of the carousel slides
// (packages/carousel/src/fonts.ts says what is in it). It is read from disk,
// only when a card needs it; next.config.ts puts the file in the build.

export const CJK_FONT_FILE =
	"packages/carousel/assets/noto-sans-cjk-subset.woff2";

interface OgFont {
	data: Buffer;
	name: string;
}

/** The site runs in apps/web, a test may run in the root of the repository. */
const ROOTS = ["../..", "."];

let loaded: OgFont[] | undefined;

function readFont(): OgFont[] {
	for (const root of ROOTS) {
		try {
			const file = join(
				/* turbopackIgnore: true */ process.cwd(),
				root,
				CJK_FONT_FILE
			);
			return [{ data: readFileSync(file), name: CJK_FAMILY }];
		} catch {
			// Not in this folder.
		}
	}
	console.error(`Share cards: ${CJK_FONT_FILE} is missing.`);
	return [];
}

/** Whether any text in a card's props has a letter only this font has. */
export function hasCjk(value: unknown): boolean {
	if (typeof value === "string") {
		return CJK_LETTER.test(value);
	}
	if (Array.isArray(value)) {
		return value.some(hasCjk);
	}
	if (value && typeof value === "object") {
		return Object.values(
			isValidElement<object>(value) ? value.props : value
		).some(hasCjk);
	}
	return false;
}

/** The extra font a card needs: none for text without such letters. */
export function cjkFonts(card: unknown): OgFont[] {
	if (!hasCjk(card)) {
		return [];
	}
	loaded ??= readFont();
	return loaded;
}
