import { remarkMdxMermaid } from "fumadocs-core/mdx-plugins";
import { remarkBlockId } from "fumadocs-core/mdx-plugins/remark-block-id";
import { metaSchema, pageSchema } from "fumadocs-core/source/schema";
import { defineConfig, defineDocs } from "fumadocs-mdx/config";
import lastModified from "fumadocs-mdx/plugins/last-modified";
import { z } from "zod";

import { createDateLookup } from "./src/docs/lib/content-history";
import { createContentTimestampReader } from "./src/docs/lib/content-timestamps";
import { remarkAdsOnly } from "./src/docs/lib/remark-ads-only";
import { remarkAppUrl } from "./src/docs/lib/remark-app-url";

// The page's last commit date: from Git in a full clone, from the committed
// content-timestamps.json in a Docker build (shallow clone or no Git). A page
// missing from both gets no date rather than a failed build or the copy time.
const getLastModified = createContentTimestampReader(
	createDateLookup(process.cwd())
);

// You can customize Zod schemas for frontmatter and `meta.json` here
// see https://fumadocs.dev/docs/mdx/collections
export const docs = defineDocs({
	dir: "content/docs",
	docs: {
		schema: pageSchema.extend({
			// Written into the generated reference pages (api/reference) by
			// fumadocs-openapi: the method badges and the operations a page shows.
			// An open record on purpose: the schema strips unknown keys, so a
			// precise shape would drop what the generator adds later.
			_openapi: z.record(z.string(), z.unknown()).optional(),
		}),
		postprocess: {
			includeProcessedMarkdown: true,
		},
	},
	meta: {
		schema: metaSchema,
	},
});

export default defineConfig({
	plugins: [lastModified({ versionControl: getLastModified })],
	mdxOptions: {
		// Remote images are still sized at build time, but a slow or failed fetch
		// leaves the image unsized instead of failing the whole docs build.
		remarkImageOptions: { external: { timeout: 15_000 }, onError: "ignore" },
		// ```mermaid code blocks become the <Mermaid> component, and paragraphs,
		// list items and images get a stable id and data-block="feedback", so a
		// link or a feedback form can point at one block. remarkAppUrl moves the
		// web app's address in the pages to NEXT_PUBLIC_SITE_URL when it is set.
		// remarkAdsOnly keeps the <AdsOnly> parts only while the advertising
		// plans are on (NEXT_PUBLIC_ADS_ENABLED), and drops them otherwise.
		remarkPlugins: [
			remarkAdsOnly,
			remarkAppUrl,
			remarkMdxMermaid,
			[remarkBlockId, { addDataAttribute: "feedback" }],
		],
	},
});
