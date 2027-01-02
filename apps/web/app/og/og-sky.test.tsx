import { describe, expect, test } from "bun:test";
import { Sky } from "@updatenight/carousel/night/parts";
import { SKY_COUNT } from "@updatenight/carousel/night/sky-version";
import { isValidElement, type ReactNode } from "react";
import { renderOg } from "./og-render";
import { OgEntry } from "./og-templates";

async function bytesOf(res: Response): Promise<Buffer> {
	return Buffer.from(await res.arrayBuffer());
}

/** The addresses of the pictures in a card. */
function pictures(node: ReactNode): string[] {
	if (Array.isArray(node)) {
		return node.flatMap(pictures);
	}
	if (!isValidElement<{ children?: ReactNode; src?: string }>(node)) {
		return [];
	}
	const { children, src } = node.props;
	return [...(src ? [src] : []), ...pictures(children)];
}

const SEEDS = Array.from({ length: SKY_COUNT }, (_, seed) => seed);
const SKIES = SEEDS.flatMap((seed) => pictures(Sky({ children: null, seed })));

describe("the sky of a share card", () => {
	test("every version has a picture", () => {
		expect(new Set(SKIES).size).toBe(SKY_COUNT);
	});

	test("the same page gets the same picture every time", async () => {
		const card = () =>
			renderOg(<OgEntry kind="tool" name="Cursor" seed="cursor" />);
		const one = await bytesOf(card());
		const two = await bytesOf(card());
		expect([...one.subarray(0, 3)]).toEqual([0xff, 0xd8, 0xff]);
		expect(one.equals(two)).toBe(true);
	});

	test("every version gives another picture", async () => {
		const cards = new Set<string>();
		for (const seed of SEEDS) {
			const bytes = await bytesOf(renderOg(<Sky seed={seed}>Hello</Sky>));
			cards.add(bytes.toString("base64"));
		}
		expect(cards.size).toBe(SKY_COUNT);
	});
});
