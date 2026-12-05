import { defineConfig } from "tsdown";

// The workspace packages are bundled, so their own dependencies would be
// bundled with them. The database driver must not be: better-auth's MongoDB
// adapter is external and loads mongodb and bson from node_modules, and a
// second, bundled copy gives mongoose an ObjectId class it rejects
// ("Cast to ObjectId failed" on userId, 5 Dec 2026). Keeping mongoose,
// mongodb and bson external leaves one copy of each in the process.
const sharedDriver = [/^mongoose(\/|$)/, /^mongodb(\/|$)/, /^bson(\/|$)/];

export default defineConfig({
	entry: "./src/index.ts",
	format: "esm",
	outDir: "./dist",
	clean: true,
	noExternal: [/@updatenight\/.*/],
	external: sharedDriver,
});
