// The illustrated parts of the share images, as SVG strings. takumi
// rasterises them as images, the same way it draws the logo, so no part of
// the art depends on layout support in the renderer.

import { INK, oklch, seeded } from "./og-theme";

export function svgUri(svg: string): string {
	return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}

/** A part of the picture: left, top, width and height. */
export type Box = [x: number, y: number, width: number, height: number];

/**
 * A field of stars. `floor` is the lowest row, in percent of the height. No
 * star stands in a box of `clear`: between letters it reads as a stray dot.
 */
export function starsSvg(
	seed: number,
	width = 1200,
	height = 630,
	floor = 62,
	count = 80,
	clear: Box[] = []
): string {
	const r = seeded(seed);
	const dots = Array.from({ length: count }, () => {
		const x = r() * width;
		const y = (r() * floor * height) / 100;
		const big = r() < 0.12;
		const radius = big ? 2.2 : 0.8 + r() * 0.9;
		const opacity = big ? 0.95 : 0.35 + r() * 0.5;
		const hidden = clear.some(
			([left, top, w, h]) =>
				x >= left && x <= left + w && y >= top && y <= top + h
		);
		return hidden
			? ""
			: `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${radius.toFixed(2)}" fill="#fff" opacity="${opacity.toFixed(2)}"/>`;
	});
	return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${dots.join("")}</svg>`;
}

const BASE = 260;

// The business district: [x, width, height, roof].
const TOWERS: [number, number, number, "flat" | "spire" | "step" | "slant"][] =
	[
		[30, 44, 104, "flat"],
		[78, 36, 150, "step"],
		[118, 52, 196, "spire"],
		[174, 30, 132, "flat"],
		[208, 48, 222, "slant"],
		[260, 40, 172, "flat"],
		[304, 56, 206, "step"],
		[364, 34, 142, "flat"],
		[402, 50, 182, "spire"],
		[456, 34, 120, "flat"],
		[494, 44, 92, "flat"],
	];

const FAR: [number, number, number][] = [
	[0, 60, 70],
	[56, 40, 118],
	[150, 46, 96],
	[230, 38, 150],
	[340, 60, 110],
	[440, 42, 136],
	[540, 70, 80],
	[640, 50, 66],
	[880, 60, 92],
	[1040, 54, 74],
	[1150, 60, 98],
];

function tower(
	x: number,
	w: number,
	h: number,
	roof: string,
	seed: number
): string {
	const top = BASE - h;
	const r = seeded(seed);
	let out = `<rect x="${x}" y="${top}" width="${w}" height="${h}"/>`;
	if (roof === "spire") {
		out += `<path d="M${x + w / 2 - 2} ${top} L${x + w / 2} ${top - 26} L${x + w / 2 + 2} ${top}Z"/>`;
	}
	if (roof === "step") {
		out += `<rect x="${x + w * 0.2}" y="${top - 12}" width="${w * 0.6}" height="12"/>`;
	}
	if (roof === "slant") {
		out += `<path d="M${x} ${top} L${x + w} ${top - 18} L${x + w} ${top}Z"/>`;
	}
	for (let y = top + 10; y < BASE - 8; y += 9) {
		for (let wx = x + 5; wx < x + w - 6; wx += 7) {
			if (r() < 0.16) {
				out += `<rect x="${wx}" y="${y}" width="3" height="3" fill="${INK.window}" opacity="0.55"/>`;
			}
		}
	}
	return out;
}

/**
 * Singapore at night, 1200 by 260: the business district, Marina Bay Sands,
 * the Flyer and the Supertrees. The same drawing as the /deals poster.
 */
export function singaporeSvg(): string {
	const capsules = Array.from({ length: 28 }, (_, i) => {
		const a = (i / 28) * Math.PI * 2;
		const fill = i % 4 === 0 ? oklch(0.88, 0.13, 202.9) : INK.window;
		return `<circle cx="${(1010 + Math.cos(a) * 82).toFixed(1)}" cy="${(150 + Math.sin(a) * 82).toFixed(1)}" r="2.6" fill="${fill}"/>`;
	}).join("");
	const spokes = Array.from({ length: 16 }, (_, i) => {
		const a = (i / 16) * Math.PI * 2;
		return `<line x1="1010" y1="150" x2="${(1010 + Math.cos(a) * 82).toFixed(1)}" y2="${(150 + Math.sin(a) * 82).toFixed(1)}" stroke-width="0.8"/>`;
	}).join("");
	const trees: [number, number, number][] = [
		[1096, 168, 46],
		[1136, 136, 60],
		[1120, 200, 30],
		[1176, 180, 42],
	];
	const trunks = trees
		.map(
			([cx, top, w]) =>
				`<path d="M${cx - 6} ${BASE} L${cx + 6} ${BASE} L${cx + 2} ${top + 20} L${cx - 2} ${top + 20}Z"/><path d="M${cx - w / 2} ${top} Q${cx} ${top + 4} ${cx + w / 2} ${top} Q${cx + 6} ${top + 16} ${cx + 3} ${top + 26} L${cx - 3} ${top + 26} Q${cx - 6} ${top + 16} ${cx - w / 2} ${top}Z"/>`
		)
		.join("");
	const treeLights = trees
		.flatMap(([cx, top, w]) =>
			Array.from({ length: 7 }, (_, i) => {
				const fill = i % 2 ? oklch(0.75, 0.2, 320.6) : oklch(0.8, 0.17, 351.9);
				return `<circle cx="${(cx - w / 2 + 4 + (i * (w - 8)) / 6).toFixed(1)}" cy="${top + 1.5}" r="1.3" fill="${fill}"/>`;
			})
		)
		.join("");
	const deck = Array.from(
		{ length: 22 },
		(_, i) =>
			`<circle cx="${(690 + i * 10.4).toFixed(1)}" cy="${(95 - i * 0.32).toFixed(1)}" r="1" fill="${oklch(0.9, 0.12, 80)}" opacity="0.8"/>`
	).join("");
	return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="260" viewBox="0 0 1200 260">
<g fill="${INK.far}">${FAR.map(([x, w, h]) => `<rect x="${x}" y="${BASE - h}" width="${w}" height="${h}"/>`).join("")}</g>
<g fill="${INK.near}">${TOWERS.map(([x, w, h, roof], i) => tower(x, w, h, roof, i + 7)).join("")}
<path d="M580 260 Q584 236 596 222 Q600 244 606 260Z M600 260 Q606 228 620 212 Q622 240 626 260Z M620 260 Q628 226 644 214 Q644 242 646 260Z M640 260 Q650 236 664 228 Q662 248 664 260Z"/>
${[700, 768, 836].map((x) => `<path d="M${x} 100 L${x + 40} 100 L${x + 46} ${BASE} L${x - 8} ${BASE}Z"/>`).join("")}
<path d="M684 92 L912 84 Q926 84 930 90 L910 99 L684 101Z"/></g>
${deck}
<g stroke="${oklch(0.3, 0.05, 285)}" fill="none"><circle cx="1010" cy="150" r="82" stroke-width="3"/>${spokes}<path d="M1010 150 L984 252 M1010 150 L1036 252" stroke-width="4"/></g>
${capsules}
<rect x="958" y="238" width="104" height="22" fill="${INK.near}"/>
<g fill="${INK.near}">${trunks}</g>
${treeLights}
</svg>`;
}

/**
 * A plain city for cards that are not about a place: towers only, lower on
 * the right so a logo or picture has clear sky behind it.
 */
export function citySvg(seed = 3): string {
	const r = seeded(seed);
	let far = "";
	let near = "";
	let x = -10;
	while (x < 1210) {
		const w = 34 + r() * 44;
		const fade = x > 640 ? 0.55 : 1;
		const h = (40 + r() * 80) * fade;
		far += `<rect x="${x.toFixed(0)}" y="${(BASE - h).toFixed(0)}" width="${w.toFixed(0)}" height="${h.toFixed(0)}"/>`;
		x += w + r() * 26;
	}
	x = 6;
	let i = 0;
	const roofs = ["flat", "step", "spire", "flat", "slant"] as const;
	while (x < 1200) {
		const w = 30 + r() * 30;
		const fade = x > 640 ? 0.4 : 1;
		const h = (60 + r() * 150) * fade;
		near += tower(
			Math.round(x),
			Math.round(w),
			Math.round(h),
			roofs[i % roofs.length] ?? "flat",
			seed * 31 + i
		);
		x += w + 6 + r() * 34;
		i += 1;
	}
	return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="260" viewBox="0 0 1200 260"><g fill="${INK.far}">${far}</g><g fill="${INK.near}">${near}</g></svg>`;
}

/** The midnight clock: both hands at twelve. It doubles as the moon. */
export function clockSvg(size = 240): string {
	const ticks = Array.from({ length: 12 }, (_, i) => {
		const major = i % 3 === 0;
		return `<line x1="60" y1="9" x2="60" y2="${major ? 17 : 14}" stroke="${INK.clockTick}" stroke-width="${major ? 3 : 1.5}" stroke-linecap="round" transform="rotate(${i * 30} 60 60)"/>`;
	}).join("");
	return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 120 120">
<circle cx="60" cy="60" r="58" fill="${INK.clockFace}"/>
<circle cx="60" cy="60" r="52" fill="none" stroke="${INK.clockRing}" stroke-width="0.8"/>
${ticks}
<line x1="60" y1="62" x2="60" y2="30" stroke="${INK.clockInk}" stroke-width="6" stroke-linecap="round"/>
<line x1="60" y1="64" x2="60" y2="18" stroke="${INK.clockInk}" stroke-width="3.5" stroke-linecap="round"/>
<circle cx="60" cy="60" r="4.5" fill="${INK.pin}"/>
</svg>`;
}

/**
 * Twelve moons in an arc for the referral card: one per reward a year.
 * `lit` of them are full, the rest are outlines.
 */
export function moonsSvg(lit: number, width = 1056, height = 150): string {
	const r = 27;
	const moons = Array.from({ length: 12 }, (_, i) => {
		const t = i / 11;
		const cx = (r + 14 + t * (width - 2 * (r + 14))).toFixed(1);
		const cy = (
			height -
			r -
			14 -
			Math.sin(t * Math.PI) * (height - 2 * r - 28)
		).toFixed(1);
		if (i < lit) {
			return `<circle cx="${cx}" cy="${cy}" r="${r + 13}" fill="${INK.clockFace}" opacity="0.12"/><circle cx="${cx}" cy="${cy}" r="${r}" fill="${INK.clockFace}"/><circle cx="${Number(cx) - 8}" cy="${Number(cy) - 7}" r="5.5" fill="${INK.clockRing}"/><circle cx="${Number(cx) + 9}" cy="${Number(cy) + 7}" r="3.8" fill="${INK.clockRing}"/><circle cx="${Number(cx) + 6}" cy="${Number(cy) - 12}" r="2.4" fill="${INK.clockRing}"/>`;
		}
		return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${oklch(0.3, 0.06, 285)}" opacity="0.6"/><circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#fff" stroke-opacity="0.34" stroke-width="1.5" stroke-dasharray="3 6"/>`;
	}).join("");
	return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${moons}</svg>`;
}
