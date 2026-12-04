import { remarkMdxMermaid } from "fumadocs-core/mdx-plugins";
import { remarkBlockId } from "fumadocs-core/mdx-plugins/remark-block-id";
import { metaSchema, pageSchema } from "fumadocs-core/source/schema";
import { defineConfig, defineDocs } from "fumadocs-mdx/config";
import lastModified from "fumadocs-mdx/plugins/last-modified";

import { createDateLookup } from "./src/lib/content-history";
import { createContentTimestampReader } from "./src/lib/content-timestamps";

// The page's last commit date: from Git in a full clone, from the committed
// content-timestamps.json in a Docker build (shallow clone or no Git). A page
// missing from both gets no date rather than a failed build or the copy time.
const getLastModified = createContentTimestampReader(
  createDateLookup(process.cwd()),
);

// You can customize Zod schemas for frontmatter and `meta.json` here
// see https://fumadocs.dev/docs/mdx/collections
export const docs = defineDocs({
  dir: "content/docs",
  docs: {
    schema: pageSchema,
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
    // ```mermaid code blocks become the <Mermaid> component, and paragraphs,
    // list items and images get a stable id so a link can point at one block.
    remarkPlugins: [remarkMdxMermaid, remarkBlockId],
  },
});
