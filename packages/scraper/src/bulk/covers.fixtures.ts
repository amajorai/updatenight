import type { SourceContent } from "./content.ts";
import { imageSize } from "./covers-rules.ts";
import type { FetchedImage } from "./guarded-fetch.ts";

export function pngBytes(width: number, height: number): Uint8Array {
	const bytes = new Uint8Array(40);
	bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
	bytes.set([0x49, 0x48, 0x44, 0x52], 12);
	const view = new DataView(bytes.buffer);
	view.setUint32(16, width);
	view.setUint32(20, height);
	return bytes;
}

export function repoContent(
	homepage: string | undefined,
	readme = ""
): SourceContent {
	return {
		state: "ok",
		text: "",
		meta: {},
		url: "https://github.com/acme/tool",
		readme,
		github: {
			fullName: "acme/tool",
			htmlUrl: "https://github.com/acme/tool",
			archived: false,
			topics: [],
			...(homepage ? { homepage } : {}),
		},
	};
}

export function image(
	url: string,
	width: number,
	height: number
): FetchedImage {
	const bytes = pngBytes(width, height);
	const size = imageSize(bytes);
	if (!size) {
		throw new Error("bad fixture");
	}
	return { bytes, contentType: "image/png", size, url };
}
