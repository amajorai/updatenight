// Puts the pictures of the night sky into the code and the site:
//   bun scripts/sky.ts <folder>
// The folder has sky-1-1200.jpg and sky-1-2400.webp (jpg, webp or png), the
// same for 2, 3 and so on, and halo.png. The small ones go into
// src/night/sky-pictures.ts and the halo into halo-picture.ts (apart, as the
// linter reads no file over 1 MB), so a share picture needs no file and no
// network.
// The large ones go to apps/web/public/night-sky for the site's own banners.
// No picture is compressed again: that would bring back colour steps.

import {
	copyFileSync,
	existsSync,
	mkdirSync,
	readFileSync,
	writeFileSync,
} from "node:fs";
import { extname, join } from "node:path";

const TYPES: Record<string, string> = {
	".jpg": "image/jpeg",
	".png": "image/png",
	".webp": "image/webp",
};
const CODE = join(import.meta.dir, "../src/night/sky-pictures.ts");
const HALO = join(import.meta.dir, "../src/night/halo-picture.ts");
const VERSION = join(import.meta.dir, "../src/night/sky-version.ts");
const PUBLIC = join(import.meta.dir, "../../../apps/web/public/night-sky");
const COUNT = /SKY_COUNT = \d+/;

const folder = process.argv[2];
if (!folder) {
	throw new Error("Name the folder with the pictures.");
}

/** The file with this name, whatever kind of picture it is. */
function find(name: string): string | undefined {
	return Object.keys(TYPES)
		.map((type) => join(folder as string, `${name}${type}`))
		.find((file) => existsSync(file));
}

function dataUri(file: string): string {
	return `data:${TYPES[extname(file)]};base64,${readFileSync(file).toString("base64")}`;
}

const skies: string[] = [];
mkdirSync(PUBLIC, { recursive: true });
for (let nr = 1; ; nr++) {
	const small = find(`sky-${nr}-1200`);
	const large = find(`sky-${nr}-2400`);
	if (!(small || large)) {
		break;
	}
	if (!(small && large)) {
		throw new Error(`Sky ${nr} needs both sizes.`);
	}
	if (extname(large) !== ".webp") {
		throw new Error(
			`The large sky ${nr} must be a webp: the site asks for it.`
		);
	}
	skies.push(dataUri(small));
	copyFileSync(large, join(PUBLIC, `${nr}.webp`));
}
const halo = find("halo");
if (skies.length === 0 || !halo) {
	throw new Error("There is no sky-1-1200 or no halo in the folder.");
}

writeFileSync(
	CODE,
	`// Written by scripts/sky.ts, not by hand. Kept in the code like the fonts, so
// the share picture routes need no file read and no network.

/** The skies, 1200 by 630, as data URIs: one for each \`skyVersion\`. */
export const SKIES: readonly string[] = [
${skies.map((sky) => `\t"${sky}",`).join("\n")}
];
`
);
writeFileSync(
	HALO,
	`// Written by scripts/sky.ts, not by hand.

/** The light around the clock, see-through at its edge. */
export const HALO =
	"${dataUri(halo)}";
`
);
writeFileSync(
	VERSION,
	readFileSync(VERSION, "utf8").replace(COUNT, `SKY_COUNT = ${skies.length}`)
);
console.info(`${skies.length} skies are in.`);
