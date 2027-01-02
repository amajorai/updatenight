import { expect, test } from "bun:test";
import { BADGE_TILE } from "@updatenight/ui/lib/badge-classes";
import { renderToStaticMarkup } from "react-dom/server";
import { Badge, StatusBadge } from "./badge";
import { TYPE_BADGES, TypeBadge } from "./type-badge";

const OKLCH = /oklch\(([\d.]+)_([\d.]+)_([\d.]+)\)/g;

const clamp = (value: number) => Math.min(1, Math.max(0, value));

/** The luminance of an oklch colour, for the contrast formula of WCAG. */
function luminance(light: number, chroma: number, hue: number): number {
	const angle = (hue * Math.PI) / 180;
	const a = chroma * Math.cos(angle);
	const b = chroma * Math.sin(angle);
	const l = (light + 0.396_337_777_4 * a + 0.215_803_757_3 * b) ** 3;
	const m = (light - 0.105_561_345_8 * a - 0.063_854_172_8 * b) ** 3;
	const s = (light - 0.089_484_177_5 * a - 1.291_485_548 * b) ** 3;
	const red = 4.076_741_662_1 * l - 3.307_711_591_3 * m + 0.230_969_929_2 * s;
	const green =
		-1.268_438_004_6 * l + 2.609_757_401_1 * m - 0.341_319_396_5 * s;
	const blue = -0.004_196_086_3 * l - 0.703_418_614_7 * m + 1.707_614_701 * s;
	return 0.2126 * clamp(red) + 0.7152 * clamp(green) + 0.0722 * clamp(blue);
}

test("the white icon stands out on every tile, in light and in dark", () => {
	for (const [tone, classes] of Object.entries(BADGE_TILE)) {
		if (tone === "ink") {
			continue;
		}
		const colours = [...classes.matchAll(OKLCH)];
		expect(colours).toHaveLength(2);
		for (const [, light, chroma, hue] of colours) {
			const back = luminance(Number(light), Number(chroma), Number(hue));
			expect(1.05 / (back + 0.05)).toBeGreaterThanOrEqual(3);
		}
	}
});

test("a type always has its word beside its tile", () => {
	for (const type of Object.keys(TYPE_BADGES) as (keyof typeof TYPE_BADGES)[]) {
		const html = renderToStaticMarkup(<TypeBadge type={type} />);
		expect(html).toContain(TYPE_BADGES[type].label);
		expect(html).toContain('data-slot="badge-tile"');
	}
});

test("a status has a tile and a tag has none", () => {
	expect(
		renderToStaticMarkup(<StatusBadge state="good">Open</StatusBadge>)
	).toContain('data-slot="badge-tile"');
	expect(renderToStaticMarkup(<Badge>css</Badge>)).not.toContain("badge-tile");
});
