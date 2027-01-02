import { fileURLToPath } from "node:url";
import { defineConfig } from "tsdown";
import { buildGitSha } from "../../packages/config/src/build-version.ts";

// The commit this bundle is built from, written into it (src/version.ts):
// the server image has no .git at run time. The Dockerfile's build stage
// has .git/HEAD and its refs (.dockerignore), or a builder passes UN_GIT_SHA.
const gitSha = buildGitSha(fileURLToPath(new URL("../../", import.meta.url)));

// The workspace packages are bundled, so their own dependencies would be
// bundled with them. The database driver must not be: better-auth's MongoDB
// adapter is external and loads mongodb and bson from node_modules, and a
// second, bundled copy gives mongoose an ObjectId class it rejects
// ("Cast to ObjectId failed" on userId, 5 Dec 2026). Keeping mongoose,
// mongodb and bson external leaves one copy of each in the process.
const sharedDriver = [/^mongoose(\/|$)/, /^mongodb(\/|$)/, /^bson(\/|$)/];

// The PDF reader stays a package in node_modules too: it loads its own parts by
// name, and only the resume reader process loads it. "bun" is the runtime.
const pdfReader = /^unpdf(\/|$)/;

// The newsletter banner is drawn by a native module, which finds its own file
// for the machine it runs on in node_modules.
const pictureDrawer = /^@takumi-rs\//;

// Five entries share one bundle and these rules: the server, three commands run
// in the server container: the internal newsletter test send
// (dist/newsletter-test-send.mjs), the banners of past newsletter issues
// (dist/newsletter-banners.mjs) and two-step sign-in for admins
// (dist/two-step.mjs), and the process that reads the text of one PDF resume
// (dist/resume-reader.mjs), which the server starts itself.
export default defineConfig({
	entry: [
		"./src/index.ts",
		"./src/newsletter-banners.ts",
		"./src/newsletter-test-send.ts",
		"./src/resume-reader.ts",
		"./src/two-step.ts",
	],
	format: "esm",
	outDir: "./dist",
	clean: true,
	noExternal: [/@updatenight\/.*/],
	external: [...sharedDriver, pdfReader, pictureDrawer, "bun"],
	define: { __UN_GIT_SHA__: JSON.stringify(gitSha ?? "") },
});
