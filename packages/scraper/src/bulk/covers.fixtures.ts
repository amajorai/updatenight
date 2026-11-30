import { pngBytes } from "../testing/image-bytes.ts";
import type { SourceContent } from "./content.ts";
import { imageSize } from "./covers-rules.ts";
import type { FetchedImage } from "./guarded-fetch.ts";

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
