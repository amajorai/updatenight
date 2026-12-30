// Pictures, a video file and a YouTube player that are all made up, for the
// media of stories and catalog entries.

import { readFileSync } from "node:fs";
import path from "node:path";
import { pictureAnswer } from "./outside.picture.mjs";

export const MEDIA = "https://media.log-lantern.example";
const CLIP = readFileSync(
	path.join(import.meta.dirname, "feature-media.clip.webm")
);
const SIZE = /^\/(\d+)x(\d+)-(\d+)\.png$/;
const PLAYER = `<!doctype html><title>Made-up player</title>
<body style="margin:0;display:grid;place-items:center;height:100vh;background:#223;color:#fff;font:20px sans-serif">Made-up player`;

const still = () => pictureAnswer(480, 360, [200, 60, 60]);

export const answers = {
	"i.ytimg.com": still,
	"media.log-lantern.example": (request) => {
		const { pathname } = new URL(request.url);
		if (pathname === "/clip.webm") {
			return new Response(CLIP, { headers: { "content-type": "video/webm" } });
		}
		const [, width, height, nr] = pathname.match(SIZE) ?? [];
		return width
			? pictureAnswer(Number(width), Number(height), [
					60 + ((Number(nr) * 67) % 180),
					60 + ((Number(nr) * 41) % 180),
					60 + ((Number(nr) * 97) % 180),
				])
			: new Response("Not here", { status: 404 });
	},
	"www.youtube-nocookie.com": () =>
		new Response(PLAYER, { headers: { "content-type": "text/html" } }),
};
