// Colours, sizes and small helpers shared by every share image.
// They are drawn by takumi, which reads no stylesheet, so the night
// sky and the 2026 accent are rebuilt here from the same oklch values the
// site's CSS uses (globals.css and the deals styles).

export const OG_SIZE = { width: 1200, height: 630 } as const;

/** The seven 2026 accent hues, the same set the directory monograms use. */
export const ACCENT_HUES = [72, 351.9, 320.6, 276, 202.9, 152.9, 122.8];

/** One accent hue per name, the same pick as the directory monograms. */
export function hueFor(name: string): number {
	let hash = 0;
	for (const char of name) {
		hash = (hash * 31 + char.charCodeAt(0)) % 9973;
	}
	return ACCENT_HUES[hash % ACCENT_HUES.length] ?? 276;
}

/** A small seeded random, so a card is the same on every render. */
export function seeded(seed: number) {
	let s = seed;
	return () => {
		s = (s * 16_807) % 2_147_483_647;
		return (s - 1) / 2_147_483_646;
	};
}

function channel(value: number) {
	const v = Math.min(1, Math.max(0, value));
	const srgb = v <= 0.003_130_8 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055;
	return Math.round(srgb * 255);
}

function toRgb(l: number, c: number, h: number): [number, number, number] {
	const rad = (h * Math.PI) / 180;
	const a = c * Math.cos(rad);
	const b = c * Math.sin(rad);
	const l3 = (l + 0.396_337_777_4 * a + 0.215_803_757_3 * b) ** 3;
	const m3 = (l - 0.105_561_345_8 * a - 0.063_854_172_8 * b) ** 3;
	const s3 = (l - 0.089_484_177_5 * a - 1.291_485_548 * b) ** 3;
	return [
		channel(4.076_741_662_1 * l3 - 3.307_711_591_3 * m3 + 0.230_969_929_2 * s3),
		channel(
			-1.268_438_004_6 * l3 + 2.609_757_401_1 * m3 - 0.341_319_396_5 * s3
		),
		channel(-0.004_196_086_3 * l3 - 0.703_418_614_7 * m3 + 1.707_614_701 * s3),
	];
}

/**
 * An oklch colour as a hex or rgba string. The SVG art is rasterised by a
 * renderer that does not read oklch, so every colour goes through here.
 */
export function oklch(l: number, c: number, h: number, alpha = 1): string {
	const [r, g, b] = toRgb(l, c, h);
	if (alpha < 1) {
		return `rgba(${r},${g},${b},${alpha})`;
	}
	return `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

/** A bright stop of the 2026 accent: lightness, chroma, hue and position. */
type AccentStop = [number, number, number, number];

const ACCENT_STOPS: [AccentStop, ...AccentStop[]] = [
	[0.831, 0.139, 72, 0],
	[0.699, 0.226, 351.9, 14],
	[0.674, 0.289, 320.6, 29],
	[0.649, 0.189, 276, 43],
	[0.878, 0.138, 202.9, 57],
	[0.896, 0.184, 152.9, 71],
	[0.938, 0.2, 122.8, 86],
	[0.831, 0.139, 72, 100],
];

/**
 * A quarter of the accent as a CSS gradient. On the site the accent is 4x
 * wider than what it paints and drifts, so only two colours show at once; a
 * still image shows one such quarter. `start` 0 is amber to pink.
 */
export function accentWindow(start = 0, angle = 90): string {
	const end = start + 25;
	const stops = ACCENT_STOPS.filter(([, , , at]) => at > start && at < end).map(
		([l, c, h, at]) => `${oklch(l, c, h)} ${((at - start) / 25) * 100}%`
	);
	const edge = (at: number) => {
		const next = ACCENT_STOPS.findIndex(([, , , p]) => p >= at);
		const [l1, c1, h1, p1] =
			ACCENT_STOPS[Math.max(0, next - 1)] ?? ACCENT_STOPS[0];
		const [l2, c2, h2, p2] = ACCENT_STOPS[next] ?? ACCENT_STOPS[0];
		const t = p2 === p1 ? 0 : (at - p1) / (p2 - p1);
		// Hues are close enough between neighbours that a straight mix reads right.
		const mix = (x: number, y: number) => x + (y - x) * t;
		const dh = ((h2 - h1 + 540) % 360) - 180;
		return oklch(mix(l1, l2), mix(c1, c2), (h1 + dh * t + 360) % 360);
	};
	return `linear-gradient(${angle}deg, ${edge(start)} 0%, ${stops.join(", ")}${stops.length ? ", " : ""}${edge(end)} 100%)`;
}

export const INK = {
	/** Sky, top to bottom. */
	skyTop: oklch(0.15, 0.035, 268),
	skyMid: oklch(0.2, 0.055, 282),
	skyLow: oklch(0.14, 0.03, 262),
	/** Silhouettes in front of the glow. */
	near: oklch(0.12, 0.03, 268),
	far: oklch(0.25, 0.055, 288),
	window: oklch(0.9, 0.1, 85),
	clockFace: oklch(0.95, 0.035, 85),
	clockRing: oklch(0.85, 0.04, 85),
	clockInk: oklch(0.25, 0.05, 280),
	clockTick: oklch(0.42, 0.05, 280),
	pin: oklch(0.6, 0.22, 351.9),
	paper: oklch(0.975, 0.012, 85),
	paperInk: oklch(0.2, 0.03, 275),
} as const;

/** The font of Chinese, Japanese and Korean letters (./og-cjk.ts). */
export const CJK_FAMILY = "Noto Sans CJK";

/** A Chinese, Japanese or Korean letter, about as wide as two Latin ones. */
export const CJK_LETTER =
	/[\u3000-\u318f\u31f0-\u31ff\u3400-\u9fff\uac00-\ud7a3\uff00-\uffef]/;

/** The length of a text in Latin letters, for the room it takes on a card. */
function widthOf(text: string): number {
	let width = 0;
	for (const letter of text) {
		width += CJK_LETTER.test(letter) ? 2 : letter.length;
	}
	return width;
}

/** The first letter of a name for its tile, an emoji as a whole. */
export function monogram(name: string): string {
	const [first] = new Intl.Segmenter("en").segment(name.trim());
	return (first?.segment ?? "U").toUpperCase();
}

/** Font size that keeps a title inside its box: shorter titles go bigger. */
export function fitTitle(
	text: string,
	steps: [number, number][],
	fallback: number
) {
	const width = widthOf(text);
	for (const [maxChars, size] of steps) {
		if (width <= maxChars) {
			return size;
		}
	}
	return fallback;
}

const TRAILING_ZERO = /\.0$/;

/** 12400 as "12.4k", 980 as "980". */
export function compact(value: number): string {
	if (value >= 1_000_000) {
		return `${(value / 1_000_000).toFixed(value >= 10_000_000 ? 0 : 1).replace(TRAILING_ZERO, "")}M`;
	}
	if (value >= 1000) {
		return `${(value / 1000).toFixed(value >= 100_000 ? 0 : 1).replace(TRAILING_ZERO, "")}k`;
	}
	return String(value);
}
