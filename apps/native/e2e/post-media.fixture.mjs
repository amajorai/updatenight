// Posts with photos and an article, and the pictures they show.

import { seedPost } from "./native-workflows.fixture.mjs";

const PHOTO_ORIGIN = "https://photos.example.test";
const PIXEL = Buffer.from(
	"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
	"base64",
);

function photo(id, alt) {
	return { alt, height: 600, id, url: `${PHOTO_ORIGIN}/${id}.png`, width: 800 };
}

export const photoPost = {
	...seedPost,
	attachments: [
		photo("lamp", "A blue lamp on a desk"),
		photo("broken", "A photo that is gone"),
		photo("plain", ""),
	],
	body: "Three photos of the new office.",
	id: "post-photos-1",
};

export const articlePost = {
	...seedPost,
	article: {
		cover: null,
		excerpt: "What we changed and what it cost.",
		readingMinutes: 4,
		title: "How we made the index faster",
	},
	body: "How we made the index faster What we changed and what it cost.",
	id: "post-article-1",
};

/** Serves the photos; the one named "broken" is not there. */
export async function servePhotos(context) {
	await context.route(`${PHOTO_ORIGIN}/**`, (route) =>
		route.request().url().includes("broken")
			? route.fulfill({ status: 404 })
			: route.fulfill({ body: PIXEL, contentType: "image/png" }),
	);
}
