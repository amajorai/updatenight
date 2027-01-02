// Renders one newsletter issue to an HTML file, to look at it in a browser
// or to paste it into a mail tester.
//
//   bun scripts/render-newsletter.tsx weekly props.json out.html
//   bun scripts/render-newsletter.tsx daily props.json out.html
//
// props.json holds WeeklyDigestProps or DailyDigestProps.
import { readFile, writeFile } from "node:fs/promises";
import {
	renderDailyDigest,
	renderWeeklyDigest,
} from "../src/templates/newsletter/render.tsx";
import type {
	DailyDigestProps,
	WeeklyDigestProps,
} from "../src/templates/newsletter/types.ts";

const [edition, propsPath, outPath] = process.argv.slice(2);

if (!(edition && propsPath && outPath)) {
	throw new Error(
		"Usage: bun scripts/render-newsletter.tsx <weekly|daily> <props.json> <out.html>"
	);
}

const props: unknown = JSON.parse(await readFile(propsPath, "utf8"));
const html =
	edition === "daily"
		? await renderDailyDigest(props as DailyDigestProps)
		: await renderWeeklyDigest(props as WeeklyDigestProps);

await writeFile(outPath, html);
