// Renders one newsletter issue to an HTML file, to look at it in a browser
// or to paste it into a mail tester.
//
//   bun scripts/render-newsletter.tsx weekly props.json out.html
//   bun scripts/render-newsletter.tsx daily props.json out.html
//
// props.json holds WeeklyDigestProps or DailyDigestProps.
import { readFile, writeFile } from "node:fs/promises";
import { render } from "@react-email/components";
import { DailyDigestEmail } from "../src/templates/newsletter/daily-digest.tsx";
import type {
	DailyDigestProps,
	WeeklyDigestProps,
} from "../src/templates/newsletter/types.ts";
import { WeeklyDigestEmail } from "../src/templates/newsletter/weekly-digest.tsx";

const [edition, propsPath, outPath] = process.argv.slice(2);

if (!(edition && propsPath && outPath)) {
	throw new Error(
		"Usage: bun scripts/render-newsletter.tsx <weekly|daily> <props.json> <out.html>"
	);
}

const props: unknown = JSON.parse(await readFile(propsPath, "utf8"));
const html =
	edition === "daily"
		? await render(<DailyDigestEmail {...(props as DailyDigestProps)} />)
		: await render(<WeeklyDigestEmail {...(props as WeeklyDigestProps)} />);

await writeFile(outPath, html);
