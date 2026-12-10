// The id of this build of the site, set by next.config.ts and inlined into
// the code at build time. The page compares it with the deployed one
// (app/version.json/route.ts, src/components/fresh-build.tsx), and files
// that keep their name from one deploy to the next can carry it in
// their URL, so a reader never gets last deploy's copy from a cache.

/** "dev" outside a build (the dev server's worker is off, tests). */
export const BUILD_ID: string = process.env.UN_BUILD_ID || "dev";

/** A same-site file's URL with this build in it: "/icons/a.png?v=<id>". */
export function versioned(path: string, build: string = BUILD_ID): string {
	const hash = path.indexOf("#");
	const bare = hash === -1 ? path : path.slice(0, hash);
	const fragment = hash === -1 ? "" : path.slice(hash);
	const joiner = bare.includes("?") ? "&" : "?";
	return `${bare}${joiner}v=${encodeURIComponent(build)}${fragment}`;
}
