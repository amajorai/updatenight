// The drawn parts of a slide, as SVG strings: the stars, the city and the
// midnight clock. takumi draws them as pictures, so nothing here depends on
// what its layout supports. Its SVG renderer does not read oklch, so the
// colours are the hex of the site's night palette.

const NIGHT = {
	near: "#030511",
	far: "#211d3a",
	window: "#fdd990",
	clockFace: "#f9edd5",
	clockRing: "#daccb1",
	clockInk: "#1d1e39",
	clockTick: "#474a68",
	pin: "#d92d8e",
} as const;

export function svgUri(svg: string): string {
	return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}

/** A small seeded random, so a slide is the same on every render. */
function seeded(seed: number) {
	let s = Math.max(1, seed);
	return () => {
		s = (s * 16_807) % 2_147_483_647;
		return (s - 1) / 2_147_483_646;
	};
}

/** A box no star is drawn in: left, top, right, bottom. */
export type Box = [x0: number, y0: number, x1: number, y1: number];

/**
 * A field of stars over the top `floor` share of the slide. No star lands
 * in a `skip` box, so none sits between words like a stray full stop.
 */
export function starsSvg(
	seed: number,
	width: number,
	height: number,
	skip: Box[] = [],
	floor = 0.66,
	count = 150
): string {
	const r = seeded(seed);
	const dots: string[] = [];
	for (let i = 0; i < count; i += 1) {
		const cx = r() * width;
		const cy = r() * floor * height;
		const big = r() < 0.1;
		const radius = big ? 2.6 : 1 + r() * 1.1;
		const opacity = big ? 0.95 : 0.3 + r() * 0.5;
		const hidden = skip.some(
			([x0, y0, x1, y1]) => cx > x0 && cx < x1 && cy > y0 && cy < y1
		);
		if (!hidden) {
			dots.push(
				`<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${radius.toFixed(2)}" fill="#fff" opacity="${opacity.toFixed(2)}"/>`
			);
		}
	}
	return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${dots.join("")}</svg>`;
}

const ROOFS = ["flat", "step", "mast", "flat", "slant", "flat"] as const;

function tower(
	x: number,
	w: number,
	h: number,
	base: number,
	roof: (typeof ROOFS)[number],
	seed: number
): string {
	const top = base - h;
	const r = seeded(seed);
	let out = `<rect x="${x}" y="${top}" width="${w}" height="${h}"/>`;
	if (roof === "mast") {
		out += `<path d="M${x + w / 2 - 2.5} ${top} L${x + w / 2} ${top - 34} L${x + w / 2 + 2.5} ${top}Z"/>`;
	}
	if (roof === "step") {
		out += `<rect x="${x + w * 0.2}" y="${top - 14}" width="${w * 0.6}" height="14"/>`;
	}
	if (roof === "slant") {
		out += `<path d="M${x} ${top} L${x + w} ${top - 22} L${x + w} ${top}Z"/>`;
	}
	for (let y = top + 12; y < base - 10; y += 12) {
		for (let wx = x + 6; wx < x + w - 8; wx += 9) {
			if (r() < 0.17) {
				out += `<rect x="${wx}" y="${y}" width="4" height="4" fill="${NIGHT.window}" opacity="0.6"/>`;
			}
		}
	}
	return out;
}

/**
 * A city along the bottom of a slide: a far row and a near row of towers
 * with a few lit windows. `dip` lowers the towers around the middle, so a
 * line of text can sit on the city.
 */
export function citySvg(
	seed: number,
	width: number,
	height: number,
	dip = 0
): string {
	const r = seeded(seed);
	const scale = (x: number) => 1 - dip * Math.sin((x / width) * Math.PI) ** 2;
	let far = "";
	let near = "";
	let x = -12;
	while (x < width + 12) {
		const w = 40 + r() * 52;
		const h = (0.3 + r() * 0.42) * height * scale(x);
		far += `<rect x="${x.toFixed(0)}" y="${(height - h).toFixed(0)}" width="${w.toFixed(0)}" height="${h.toFixed(0)}"/>`;
		x += w + r() * 22;
	}
	x = 4;
	let i = 0;
	while (x < width) {
		const w = 36 + r() * 38;
		const h = (0.26 + r() * 0.6) * height * scale(x);
		near += tower(
			Math.round(x),
			Math.round(w),
			Math.round(h),
			height,
			ROOFS[i % ROOFS.length] ?? "flat",
			seed * 31 + i
		);
		x += w + 8 + r() * 30;
		i += 1;
	}
	return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><g fill="${NIGHT.far}">${far}</g><g fill="${NIGHT.near}">${near}</g></svg>`;
}

/** The midnight clock: both hands at twelve. It doubles as the moon. */
export function clockSvg(size: number): string {
	const ticks = Array.from({ length: 12 }, (_, i) => {
		const major = i % 3 === 0;
		return `<line x1="60" y1="9" x2="60" y2="${major ? 17 : 14}" stroke="${NIGHT.clockTick}" stroke-width="${major ? 3 : 1.5}" stroke-linecap="round" transform="rotate(${i * 30} 60 60)"/>`;
	}).join("");
	return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 120 120"><circle cx="60" cy="60" r="58" fill="${NIGHT.clockFace}"/><circle cx="60" cy="60" r="52" fill="none" stroke="${NIGHT.clockRing}" stroke-width="0.8"/>${ticks}<line x1="60" y1="62" x2="60" y2="30" stroke="${NIGHT.clockInk}" stroke-width="6" stroke-linecap="round"/><line x1="60" y1="64" x2="60" y2="18" stroke="${NIGHT.clockInk}" stroke-width="3.5" stroke-linecap="round"/><circle cx="60" cy="60" r="4.5" fill="${NIGHT.pin}"/></svg>`;
}
