import { describe, expect, it } from "bun:test";
import { fetchPublicBytes } from "./news-image-fetch.ts";
import { assertImageStorage, newsImageUpdate } from "./news-image-record.ts";

const IMAGE_TYPE = /^image\//;

describe("recording the result and the storage settings", () => {
	it("writes the picture or the skip reason with the check time", () => {
		const now = new Date("2026-11-29T00:00:00Z");
		expect(
			newsImageUpdate(
				{
					kind: "stored",
					image: "https://i.example.com/news/1.jpg",
					media: [
						{
							kind: "image",
							url: "https://i.example.com/news/1.jpg",
							width: 1200,
							height: 630,
						},
					],
					origin: "https://e.com/og.jpg",
					size: { width: 1200, height: 630 },
					source: "og",
				},
				now
			)
		).toEqual({
			$set: {
				image: "https://i.example.com/news/1.jpg",
				imageSource: "og",
				imageOrigin: "https://e.com/og.jpg",
				imageCheckedAt: now,
			},
			$unset: { imageSkip: "", media: "" },
		});
		expect(newsImageUpdate({ kind: "skip", reason: "no-image" }, now)).toEqual({
			$set: { imageSkip: "no-image", imageCheckedAt: now },
			$unset: { image: "", imageSource: "", media: "", imageOrigin: "" },
		});
	});

	it("writes the media list for several pictures or a video", () => {
		const now = new Date("2026-12-11T00:00:00Z");
		const lead = {
			kind: "image" as const,
			url: "https://i.example.com/news/1.jpg",
		};
		const base = {
			kind: "stored" as const,
			image: lead.url,
			origin: "https://e.com/og.jpg",
			size: { width: 1200, height: 630 },
			source: "og" as const,
		};
		const several = [
			lead,
			{ kind: "image" as const, url: "https://i.example.com/news/1-2.jpg" },
		];
		const update = newsImageUpdate({ ...base, media: several }, now);
		expect(update.$set).toMatchObject({ media: several });
		expect(update.$unset).toEqual({ imageSkip: "" });
		const video = [
			{
				kind: "video" as const,
				url: "https://video.twimg.com/v.mp4",
				poster: lead.url,
			},
		];
		expect(newsImageUpdate({ ...base, media: video }, now).$set).toMatchObject({
			media: video,
		});
	});

	it("names the missing R2 settings and wants an https public URL", () => {
		expect(() => assertImageStorage({})).toThrow("R2_BUCKET");
		const full = {
			R2_ACCOUNT_ID: "a",
			R2_ACCESS_KEY_ID: "b",
			R2_SECRET_ACCESS_KEY: "c",
			R2_BUCKET: "d",
			R2_PUBLIC_URL: "https://images.example.com",
		};
		expect(() => assertImageStorage(full)).not.toThrow();
		expect(() =>
			assertImageStorage({ ...full, R2_PUBLIC_URL: "http://x.example.com" })
		).toThrow("https");
	});
});

describe("the guarded fetch of bytes", () => {
	const options = {
		accept: "image/*",
		contentType: IMAGE_TYPE,
		maxBytes: 1000,
	};

	it("refuses private, local and non-https addresses before any request", async () => {
		for (const url of [
			"https://127.0.0.1/a.png",
			"https://10.0.0.1/a.png",
			"https://[::1]/a.png",
			"https://localhost/a.png",
			"http://example.com/a.png",
			"https://example.com:8443/a.png",
		]) {
			await expect(fetchPublicBytes(url, options)).rejects.toThrow();
		}
	});
});
