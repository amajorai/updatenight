import { execFile } from "node:child_process";
import path from "node:path";
import { promisify } from "node:util";
import { remarkMdxMermaid } from "fumadocs-core/mdx-plugins";
import { remarkBlockId } from "fumadocs-core/mdx-plugins/remark-block-id";
import { metaSchema, pageSchema } from "fumadocs-core/source/schema";
import { defineConfig, defineDocs } from "fumadocs-mdx/config";
import lastModified from "fumadocs-mdx/plugins/last-modified";

import { createContentTimestampReader } from "./src/lib/content-timestamps";

const execFileAsync = promisify(execFile);

// The page's last Git commit date. A build without Git history (a Docker copy)
// gets no date rather than a failed build or the copy time.
const getLastModified = createContentTimestampReader(async (filePath) => {
  const cwd = process.cwd();
  const { stdout } = await execFileAsync(
    "git",
    ["log", "-1", "--format=%aI", "--", path.relative(cwd, filePath)],
    { cwd, encoding: "utf8", timeout: 10_000 },
  );
  return stdout;
});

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
