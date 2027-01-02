import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { HomeSpotlight } from "@/src/components/home/home-spotlight";
import {
	keepNewsletterSwitch,
	SWITCH_VALUES,
	setNewsletterSwitch,
} from "@/src/lib/newsletter-public.fixtures";

/**
 * The directory page, robots.txt and llms.txt read the public newsletter
 * switch from the environment themselves. Each is run with the variable
 * unset, set to "true" and set to a wrong value ("1"); only "true" shows the
 * newsletter. The directory's API answers are empty stand-ins: the test is
 * about the switch, not the list.
 */

mock.module("@/src/lib/server-api", () => ({
	serverFetch: () => Promise.resolve({ items: [], total: 0 }),
}));

const directory = (await import("./directory/page")).default;
const robots = (await import("./robots")).default;
const llms = await import("./llms.txt/route");

afterAll(keepNewsletterSwitch());
beforeEach(() => setNewsletterSwitch(SWITCH_VALUES.off));

type SpotlightElement = ReactElement<Parameters<typeof HomeSpotlight>[0]>;

/** The directory spotlight in a rendered page tree, or null when there is none. */
function findSpotlight(node: ReactNode): SpotlightElement | null {
	if (Array.isArray(node)) {
		for (const child of node) {
			const found = findSpotlight(child);
			if (found) {
				return found;
			}
		}
		return null;
	}
	if (!isValidElement<{ children?: ReactNode }>(node)) {
		return null;
	}
	if (node.type === HomeSpotlight) {
		return node as SpotlightElement;
	}
	return findSpotlight(node.props.children);
}

/** The landing view of /directory, as the server renders it. */
async function directorySpotlight(): Promise<SpotlightElement> {
	const page = await directory({ searchParams: Promise.resolve({}) });
	const spotlight = findSpotlight(page);
	if (!spotlight) {
		throw new Error("The directory landing view has no spotlight");
	}
	return spotlight;
}

const CASES = [
	{ name: "unset", value: SWITCH_VALUES.off, shown: false },
	{ name: '"true"', value: SWITCH_VALUES.on, shown: true },
	{ name: 'the wrong value "1"', value: SWITCH_VALUES.wrong, shown: false },
] as const;

for (const { name, shown, value } of CASES) {
	describe(`with NEWSLETTER_PUBLIC_ENABLED ${name}`, () => {
		beforeEach(() => setNewsletterSwitch(value));

		test(`the directory ${shown ? "shows" : "has no"} digest signup`, async () => {
			const spotlight = await directorySpotlight();
			expect(spotlight.props.digest).toBe(shown);
			const markup = renderToStaticMarkup(spotlight);
			expect(markup.includes('type="email"')).toBe(shown);
			expect(markup.includes("One short email a week")).toBe(shown);
		});

		test(`robots.txt ${shown ? "names" : "names no"} newsletter path`, () => {
			expect(JSON.stringify(robots()).includes("/newsletter")).toBe(shown);
		});

		test(`llms.txt ${shown ? "lists" : "does not list"} the newsletter`, async () => {
			const text = await (await llms.GET()).text();
			expect(text.includes("/newsletter")).toBe(shown);
			expect(text.length).toBeGreaterThan(0);
		});
	});
}
