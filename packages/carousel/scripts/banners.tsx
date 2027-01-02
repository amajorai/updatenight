// Draws the banners that are not made by the site, on one of the shared night
// skies (#731). Run it in packages/carousel:
//   bun scripts/banners.tsx <sky picture> <output folder>
// The sky is a JPG, PNG or WebP of 2400 by 1260, its horizon at the bottom.
// It writes, and changes nothing in the repo itself:
//   banner.png, banner-dark.png   for .github (the README)
//   update-night-banner.jpg       for apps/web/public/brand-kit/banner
//   update-night-brand-kit.zip    for apps/web/public/brand-kit: today's kit
//                                 with the new banner and the wallpapers of
//                                 its wallpaper folder in it
// and prints the sizes that go into apps/web/src/lib/brand-kit-files.json.

import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { crc32 } from "node:zlib";
import { ImageResponse } from "@takumi-rs/image-response";
import type { CSSProperties, ReactElement, ReactNode } from "react";
import { INK } from "../src/night/theme";
import { sizeOf } from "../src/picture";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const KIT = join(ROOT, "apps/web/public/brand-kit");
const KIT_BANNER = "banner/update-night-banner.jpg";
const KIT_ZIP = "update-night-brand-kit.zip";
const KIT_WALLPAPERS = [
	"wallpaper/update-night-wallpaper-desktop.jpg",
	"wallpaper/update-night-wallpaper-phone.jpg",
];

const README_SIZE = { width: 2400, height: 1200 };
const KIT_SIZE = { width: 1920, height: 1080 };
const JPEG_QUALITY = 92;
/** The most bytes a banner out of git may have. */
const MAX_BANNER = 64 * 1024 * 1024;

const TAGLINE = "The social network for builders.";

interface Size {
	height: number;
	width: number;
}

interface Box extends Size {
	left: number;
	top: number;
}

const TYPES: Record<string, string> = {
	".jpeg": "image/jpeg",
	".jpg": "image/jpeg",
	".png": "image/png",
	".svg": "image/svg+xml",
	".webp": "image/webp",
};

function dataUri(bytes: Buffer, type: string): string {
	return `data:${type};base64,${bytes.toString("base64")}`;
}

function readPicture(path: string): string {
	const type = TYPES[extname(path).toLowerCase()];
	if (!type) {
		throw new Error(`${path} is not a JPG, PNG, WebP or SVG.`);
	}
	return dataUri(readFileSync(path), type);
}

/**
 * The README banners of before the night sky, out of git. The browser window
 * is cut from them, so the script still works once the files are replaced.
 */
function oldBanner(name: string): string {
	const png = execFileSync("git", ["show", `8c9bc4aa:.github/${name}`], {
		cwd: ROOT,
		maxBuffer: MAX_BANNER,
	});
	return dataUri(png, "image/png");
}

const at = (box: Box): CSSProperties => ({ position: "absolute", ...box });

function Picture({ box, src }: { box: Box; src: string }) {
	return (
		// biome-ignore lint/performance/noImgElement: takumi renders to a static image, not the DOM
		<img
			alt=""
			height={box.height}
			src={src}
			style={at(box)}
			width={box.width}
		/>
	);
}

/** A part of a picture: `inside` is the whole picture, seen through `box`. */
function Cut({
	box,
	inside,
	src,
	style,
}: {
	box: Box;
	inside: Box;
	src: string;
	style?: CSSProperties;
}) {
	return (
		<div style={{ ...at(box), display: "flex", overflow: "hidden", ...style }}>
			<Picture box={inside} src={src} />
		</div>
	);
}

/**
 * The sky over the whole banner. What does not fit is cut from the top and
 * equally from both sides, never from the bottom: the horizon is there.
 */
function Night({
	children,
	size,
	sky,
}: {
	children: ReactNode;
	size: Size;
	sky: string;
}) {
	const own = sizeOf(sky);
	if (!own) {
		throw new Error("The size of the sky picture cannot be read.");
	}
	const scale = Math.max(size.width / own.width, size.height / own.height);
	const width = Math.ceil(own.width * scale);
	const height = Math.ceil(own.height * scale);
	return (
		<div
			style={{
				position: "relative",
				display: "flex",
				overflow: "hidden",
				...size,
				background: INK.skyTop,
			}}
		>
			<Picture
				box={{
					left: Math.round((size.width - width) / 2),
					top: size.height - height,
					width,
					height,
				}}
				src={sky}
			/>
			{children}
		</div>
	);
}

// The name is cut from the white lockup of the brand kit, where it is set in
// Instrument Serif. The pixels it takes in that picture (2725 by 680):
const LOCKUP: Size = { width: 2725, height: 680 };
const NAME: Box = { left: 524, top: 129, width: 2121, height: 467 };
/** Room around a cut, so that no soft edge of a letter is lost. */
const EDGE = 2;

/** "Update Night" with its first letter at `left` and its top at `top`. */
function Name({
	left,
	src,
	top,
	width,
}: {
	left: number;
	src: string;
	top: number;
	width: number;
}) {
	const scale = width / NAME.width;
	return (
		<Cut
			box={{
				left: left - EDGE,
				top: top - EDGE,
				width: width + EDGE * 2,
				height: Math.ceil(NAME.height * scale) + EDGE * 2,
			}}
			inside={{
				left: EDGE - NAME.left * scale,
				top: EDGE - NAME.top * scale,
				width: LOCKUP.width * scale,
				height: LOCKUP.height * scale,
			}}
			src={src}
		/>
	);
}

// The browser window of the old banners: a frame with three dots, and the
// directory in it, which runs to the bottom of the picture.
const FRAME: Box = { left: 200, top: 472, width: 2000, height: 728 };
const PAGE: Box = { left: 220, top: 552, width: 1960, height: 648 };
const DOTS = [236, 270, 304];

// The window is all that differs. Both banners are the same night, as a
// night sky has no light version, and a dark picture reads well on white.
const WINDOWS = {
	light: { dots: "#a3abbb", file: "banner.png", frame: "#dde2ea" },
	dark: { dots: "#434c61", file: "banner-dark.png", frame: "#1d2536" },
} as const;

function ReadmeBanner({
	lockup,
	mark,
	old,
	sky,
	theme,
}: {
	lockup: string;
	mark: string;
	old: string;
	sky: string;
	theme: keyof typeof WINDOWS;
}) {
	const look = WINDOWS[theme];
	return (
		<Night size={README_SIZE} sky={sky}>
			<Picture
				box={{ left: 811.5, top: 127.5, width: 81.5, height: 121 }}
				src={mark}
			/>
			<Name left={928} src={lockup} top={126} width={660} />
			<div
				style={{
					position: "absolute",
					left: 0,
					top: 311,
					width: README_SIZE.width,
					display: "flex",
					justifyContent: "center",
					color: "rgba(255,255,255,0.86)",
					fontFamily: "Geist",
					fontSize: 42,
					fontWeight: 400,
					lineHeight: 1,
				}}
			>
				{TAGLINE}
			</div>
			<div
				style={{
					...at(FRAME),
					display: "flex",
					background: look.frame,
					borderRadius: "48px 48px 0 0",
				}}
			/>
			{DOTS.map((left) => (
				<div
					key={left}
					style={{
						...at({ left, top: 508, width: 20, height: 20 }),
						display: "flex",
						background: look.dots,
						borderRadius: 10,
					}}
				/>
			))}
			{/* Rounder than in the old picture (28), so its old frame is cut off. */}
			<Cut
				box={PAGE}
				inside={{ left: -PAGE.left, top: -PAGE.top, ...README_SIZE }}
				src={old}
				style={{ borderRadius: "30px 30px 0 0" }}
			/>
		</Night>
	);
}

function KitBanner({ mark, sky }: { mark: string; sky: string }) {
	return (
		<Night size={KIT_SIZE} sky={sky}>
			<Picture
				box={{ left: 783, top: 275, width: 357, height: 530 }}
				src={mark}
			/>
		</Night>
	);
}

async function draw(
	banner: ReactElement,
	size: Size,
	format: "jpeg" | "png"
): Promise<Buffer> {
	const response = new ImageResponse(banner, {
		...size,
		emoji: "from-font",
		format,
		...(format === "jpeg" ? { quality: JPEG_QUALITY } : {}),
	});
	return Buffer.from(await response.arrayBuffer());
}

const ZIP_END = 0x06_05_4b_50;
const ZIP_ENTRY = 0x02_01_4b_50;
const ZIP_FILE = 0x04_03_4b_50;

/**
 * The same zip with other bytes for one file. Every other file is copied as
 * it is, still packed. A JPG does not get smaller in a zip, so it is stored.
 */
function replaceInZip(zip: Buffer, ending: string, bytes: Buffer): Buffer {
	const end = zip.length - 22;
	if (end < 0 || zip.readUInt32LE(end) !== ZIP_END) {
		throw new Error("The brand kit is not a zip without a comment.");
	}
	const listStart = zip.readUInt32LE(end + 16);
	const list = Buffer.from(zip.subarray(listStart, end));
	const tail = Buffer.from(zip.subarray(end));

	const entries: { at: number; name: string; start: number }[] = [];
	for (let entry = 0; entry < list.length; ) {
		if (list.readUInt32LE(entry) !== ZIP_ENTRY) {
			throw new Error("The list of files in the brand kit cannot be read.");
		}
		const nameEnd = entry + 46 + list.readUInt16LE(entry + 28);
		entries.push({
			at: entry,
			name: list.toString("utf8", entry + 46, nameEnd),
			start: list.readUInt32LE(entry + 42),
		});
		entry =
			nameEnd + list.readUInt16LE(entry + 30) + list.readUInt16LE(entry + 32);
	}
	const found = entries.filter((entry) => entry.name.endsWith(`/${ending}`));
	const [file] = found;
	if (!file || found.length > 1) {
		throw new Error(`The brand kit has ${found.length} files ${ending}.`);
	}
	if (
		zip.readUInt32LE(file.start) !== ZIP_FILE ||
		zip.readUInt16LE(file.start + 6) % 16 >= 8
	) {
		throw new Error(`${ending} is packed in a way this script cannot read.`);
	}

	const dataStart =
		file.start +
		30 +
		zip.readUInt16LE(file.start + 26) +
		zip.readUInt16LE(file.start + 28);
	const dataEnd = dataStart + list.readUInt32LE(file.at + 20);
	const moved = bytes.length - (dataEnd - dataStart);
	const head = Buffer.from(zip.subarray(file.start, dataStart));
	// How it is packed (0: stored), then its checksum and its two sizes.
	const crc = crc32(bytes);
	head.writeUInt16LE(0, 8);
	head.writeUInt32LE(crc, 14);
	head.writeUInt32LE(bytes.length, 18);
	head.writeUInt32LE(bytes.length, 22);
	list.writeUInt16LE(0, file.at + 10);
	list.writeUInt32LE(crc, file.at + 16);
	list.writeUInt32LE(bytes.length, file.at + 20);
	list.writeUInt32LE(bytes.length, file.at + 24);
	for (const entry of entries) {
		if (entry.start > file.start) {
			list.writeUInt32LE(entry.start + moved, entry.at + 42);
		}
	}
	tail.writeUInt32LE(listStart + moved, 16);
	return Buffer.concat([
		zip.subarray(0, file.start),
		head,
		bytes,
		zip.subarray(dataEnd, listStart),
		list,
		tail,
	]);
}

const [skyPath, folderPath] = process.argv.slice(2);
if (!(skyPath && folderPath)) {
	throw new Error("Use: bun scripts/banners.tsx <sky picture> <output folder>");
}
const folder = resolve(folderPath);
mkdirSync(folder, { recursive: true });

function write(name: string, bytes: Buffer) {
	writeFileSync(join(folder, name), bytes);
	console.log(`${name}: ${bytes.length} bytes`);
}

const sky = readPicture(resolve(skyPath));
const lockup = readPicture(join(KIT, "lockup/update-night-lockup-white.png"));
const yellowMark = readPicture(join(KIT, "logo/update-night-mark-yellow.svg"));
const whiteMark = readPicture(join(KIT, "logo/update-night-mark-white.svg"));

for (const theme of ["light", "dark"] as const) {
	const { file } = WINDOWS[theme];
	const banner = (
		<ReadmeBanner
			lockup={lockup}
			mark={yellowMark}
			old={oldBanner(file)}
			sky={sky}
			theme={theme}
		/>
	);
	write(file, await draw(banner, README_SIZE, "png"));
}

const kitBanner = await draw(
	<KitBanner mark={whiteMark} sky={sky} />,
	KIT_SIZE,
	"jpeg"
);
write("update-night-banner.jpg", kitBanner);
let kit = replaceInZip(readFileSync(join(KIT, KIT_ZIP)), KIT_BANNER, kitBanner);
for (const name of KIT_WALLPAPERS) {
	kit = replaceInZip(kit, name, readFileSync(join(KIT, name)));
}
write(KIT_ZIP, kit);

console.log("For apps/web/src/lib/brand-kit-files.json:");
console.log(`  "${KIT_BANNER}": ${kitBanner.length},`);
for (const name of KIT_WALLPAPERS) {
	console.log(`  "${name}": ${readFileSync(join(KIT, name)).length},`);
}
console.log(`  "${KIT_ZIP}": ${kit.length}`);
