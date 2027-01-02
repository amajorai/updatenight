import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fitTitle, hueFor, monogram } from "@updatenight/carousel/night/theme";
import { fakeFetch } from "@/src/testing/fake-fetch";
import { CJK_FONT_FILE, cjkFonts, hasCjk } from "./og-cjk";
import { renderOg } from "./og-render";
import { OgNews, OgSite } from "./og-templates";

const WEB = join(import.meta.dir, "../..");
const { answer, calls } = fakeFetch();

async function bytesOf(res: Response): Promise<Buffer> {
	const bytes = Buffer.from(await res.arrayBuffer());
	expect([...bytes.subarray(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47]);
	return bytes;
}

describe("emoji on a share card", () => {
	test("the card is drawn when the emoji host does not answer", async () => {
		answer(() => new Response("down", { status: 503 }));
		await bytesOf(renderOg(<OgSite title="Launch 🚀 kit" />));
		expect(calls).toHaveLength(1);
		answer(() => {
			throw new Error("offline");
		});
		await bytesOf(renderOg(<OgSite title="Launch 🎉 kit" />));
	});

	test("an emoji the host does not have is left out, the rest of the card stays", async () => {
		answer(() => new Response("not found", { status: 404 }));
		const without = await bytesOf(renderOg(<OgSite title="Launch 🛰️ kit" />));
		const other = await bytesOf(renderOg(<OgSite title="Another 🛰️ name" />));
		expect(calls).toHaveLength(2);
		expect(without.equals(other)).toBe(false);
	});

	test("a slow emoji host does not hold the card for long", async () => {
		// Never answers: only the card's own limit ends the wait.
		answer(
			(_url, init) =>
				new Promise<Response>((_resolve, reject) => {
					init?.signal?.addEventListener("abort", () =>
						reject(init.signal?.reason)
					);
				})
		);
		const start = performance.now();
		await bytesOf(renderOg(<OgSite title="Launch 🧭 kit" />));
		expect(calls).toHaveLength(1);
		expect(calls[0]?.init?.signal?.aborted).toBe(true);
		// The limit is 1.5 s; the library's own is 5 s.
		expect(performance.now() - start).toBeLessThan(4000);
	});

	test("a tile shows the whole emoji a name starts with", () => {
		expect(monogram("🚀 Launch kit")).toBe("🚀");
		expect(monogram("👨‍👩‍👧 Family")).toBe("👨‍👩‍👧");
		expect(monogram(" cursor")).toBe("C");
		expect(monogram("  ")).toBe("U");
	});
});

describe("Chinese, Japanese and Korean on a share card", () => {
	test("only a card with such text gets the font", () => {
		expect(cjkFonts(<OgSite title="Update Night café" />)).toEqual([]);
		for (const title of ["深度求索", "こんにちは", "안녕하세요"]) {
			const [font] = cjkFonts(<OgSite title={title} />);
			expect(font?.data.byteLength).toBeGreaterThan(1_000_000);
		}
		expect(hasCjk({ items: [{ name: "通义" }] })).toBe(true);
	});

	test("two Chinese titles of one length are not the same boxes", async () => {
		const one = await bytesOf(renderOg(<OgSite title="深度求索" />));
		const two = await bytesOf(renderOg(<OgSite title="通义千问" />));
		expect(one.equals(two)).toBe(false);
	});

	test("the font file is there and goes into the build", () => {
		expect(existsSync(join(WEB, "../..", CJK_FONT_FILE))).toBe(true);
		const config = readFileSync(join(WEB, "next.config.ts"), "utf8");
		expect(config).toContain(`"../../${CJK_FONT_FILE}"`);
	});

	test("such a letter counts twice for the size of a title", () => {
		const steps: [number, number][] = [[6, 100]];
		expect(fitTitle("abcdef", steps, 50)).toBe(100);
		expect(fitTitle("深度求索", steps, 50)).toBe(50);
	});
});

test("a long outlet name leaves the date and the address in place", async () => {
	const long = "A Very Long Outlet Name About Developer Tools ".repeat(2);
	const card = (source: string, date?: string) =>
		renderOg(<OgNews date={date} hue={200} source={source} title="Hello" />);
	const day = "29 Nov 2026";
	// Past the limit, more letters change nothing on the card. The colour of
	// the tile comes from the name, so the longer name needs the same one.
	let longer = long;
	do {
		longer += " x";
	} while (hueFor(longer) !== hueFor(long));
	const one = await bytesOf(card(long, day));
	const two = await bytesOf(card(longer, day));
	expect(one.equals(two)).toBe(true);
	// The date is still drawn next to such a name.
	const noDate = await bytesOf(card(long));
	expect(one.equals(noDate)).toBe(false);
});
