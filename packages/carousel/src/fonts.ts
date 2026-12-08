// The slides use Geist, the font of the site's hero and body. Geist is built
// into takumi, so it needs no file. Geist has no Chinese, Japanese or Korean
// glyphs, so a slide with such text also gets a fallback font, used only
// for the characters Geist lacks. It is read from this package, never from
// the network, and only when a slide needs it.

import { readFile } from "node:fs/promises";

const FALLBACK = "Noto Sans CJK";

/** Geist for every glyph it has, the fallback for the rest. */
export const FONT_FAMILY = `Geist, "${FALLBACK}"`;

// Noto Sans CJK SC Medium (SIL Open Font License 1.1, see
// ../assets/noto-sans-cjk-LICENSE.txt). Medium sits well beside Geist at
// the weights the slides use. The file is a subset made with fontTools
// (pyftsubset, woff2): kana, common hangul and the Chinese characters of
// GB 2312, Big5 level 1, JIS X 0208 and KS X 1001. Its ascent and descent
// are set to Geist's (1005 and -295), so a line with such text is no taller
// than a line without.
const FALLBACK_FILE = new URL(
	"../assets/noto-sans-cjk-subset.woff2",
	import.meta.url
);

const NEEDS_FALLBACK =
	/[\u3000-\u30ff\u3100-\u318f\u31f0-\u31ff\u3400-\u9fff\uac00-\ud7a3\uff00-\uffef]/;

export interface SlideFont {
	data: Buffer;
	name: string;
}

let fallback: Promise<SlideFont> | undefined;

/** The font files a text needs beyond Geist: none for Latin text. */
export async function fontsFor(text: string): Promise<SlideFont[]> {
	if (!NEEDS_FALLBACK.test(text)) {
		return [];
	}
	fallback ??= readFile(FALLBACK_FILE).then((data) => ({
		data,
		name: FALLBACK,
	}));
	return [await fallback];
}
