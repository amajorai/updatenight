// The illustrated parts of the share images, as SVG strings. takumi
// rasterises them as images, the same way it draws the logo, so no part of
// the art depends on layout support in the renderer.

import { INK } from "./theme";

export function svgUri(svg: string): string {
	return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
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
		return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#fff" opacity="0.07"/><circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#fff" stroke-opacity="0.5" stroke-width="1.5" stroke-dasharray="3 6"/>`;
	}).join("");
	return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${moons}</svg>`;
}
