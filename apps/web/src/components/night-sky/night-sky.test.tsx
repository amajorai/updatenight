import { describe, expect, it } from "bun:test";
import { SKY_COUNT } from "@updatenight/carousel/night/sky-version";
import { renderToStaticMarkup } from "react-dom/server";
import { NightSky } from "./night-sky";

const PICTURE = /src="\/night-sky\/(\d+)\.webp"/;

describe("NightSky", () => {
	it("shows one of the pictures, and the same one for the same seed", () => {
		for (const seed of ["12.12", "Black Friday", "referrals", ""]) {
			const html = renderToStaticMarkup(<NightSky seed={seed} />);
			const version = Number(PICTURE.exec(html)?.[1]);
			expect(version).toBeGreaterThanOrEqual(1);
			expect(version).toBeLessThanOrEqual(SKY_COUNT);
			expect(renderToStaticMarkup(<NightSky seed={seed} />)).toBe(html);
		}
	});

	it("is hidden from screen readers and loads late, unless it is on top", () => {
		const html = renderToStaticMarkup(<NightSky seed="a" />);
		expect(html).toContain('aria-hidden="true"');
		expect(html).toContain('alt=""');
		expect(html).toContain('loading="lazy"');
		expect(renderToStaticMarkup(<NightSky priority seed="a" />)).toContain(
			'loading="eager"'
		);
	});

	it("shows the horizon, and a strip only the sky above it", () => {
		expect(renderToStaticMarkup(<NightSky seed="a" />)).toContain(
			"object-bottom"
		);
		expect(renderToStaticMarkup(<NightSky plain seed="a" />)).toContain(
			"object-top"
		);
	});
});
