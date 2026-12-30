import { describe, expect, it } from "bun:test";
import { ApiError } from "@/src/lib/api-error";
import {
	MAX_CHAT_PICTURES,
	messagePictures,
	type PendingPicture,
	parsePictureData,
	pickPictures,
	pictureParts,
	pictureProblem,
	smallerSize,
} from "./chat-picture-rules";

const file = (type: string) => new File(["x"], "picture", { type });
const data = { height: 30, id: "a".repeat(24), width: 40 };

describe("picking pictures for the chat", () => {
	it("takes pictures up to the limit and says what was left out", () => {
		const pictures = Array.from({ length: 3 }, () => file("image/png"));
		expect(pickPictures(pictures, 0)).toEqual({
			accepted: pictures,
			problem: null,
		});
		const more = pickPictures(pictures, MAX_CHAT_PICTURES - 1);
		expect(more.accepted).toHaveLength(1);
		expect(more.problem).toContain("up to 4 pictures");
		expect(pickPictures(pictures, MAX_CHAT_PICTURES).accepted).toEqual([]);
	});

	it("leaves out files that are not pictures it can use", () => {
		const { accepted, problem } = pickPictures(
			[file("image/svg+xml"), file("application/pdf"), file("image/gif")],
			0
		);
		expect(accepted).toHaveLength(1);
		expect(problem).toContain("JPEG, PNG, WebP or GIF");
	});

	it("makes a large picture fit and leaves a small one", () => {
		expect(smallerSize(1200, 800)).toBeNull();
		expect(smallerSize(4096, 3072)).toEqual({ height: 1536, width: 2048 });
		expect(smallerSize(1, 9000)).toEqual({ height: 2048, width: 1 });
	});

	it("says in plain words why an upload failed", () => {
		expect(pictureProblem(new ApiError(429, "/x"))).toContain("many pictures");
		expect(pictureProblem(new ApiError(413, "/x"))).toContain("8 MB");
		expect(pictureProblem(new Error("boom"))).not.toContain("boom");
	});

	it("names the picture, as more than one can fail", () => {
		expect(pictureProblem(new ApiError(400, "/x"), "map.png")).toStartWith(
			"map.png could not be used."
		);
		expect(pictureProblem(null, "map.png")).toStartWith("map.png did not");
	});
});

describe("pictures in a message", () => {
	it("sends the uploaded ones only", () => {
		const base = { name: "picture", preview: "blob:x" };
		const pending: PendingPicture[] = [
			{ ...base, data, key: "1", status: "ready" },
			{ ...base, key: "2", progress: 0.5, status: "uploading" },
			{ ...base, error: "No", key: "3", status: "failed" },
		];
		expect(pictureParts(pending)).toEqual([
			{ data, type: "data-chat-picture" },
		]);
	});

	it("shows them from the member's own route, whatever a message says", () => {
		const [picture, ...rest] = messagePictures(
			{
				parts: [
					{ type: "text" },
					{ data, type: "data-chat-picture" },
					{
						data: { ...data, id: "//attacker.example/x" },
						type: "data-chat-picture",
					},
				],
			},
			"https://site.example"
		);
		expect(rest).toEqual([]);
		expect(picture?.src).toBe(
			`https://site.example/api/agent/pictures/${data.id}`
		);
		expect(picture).toMatchObject({ height: 30, kind: "image", width: 40 });
	});

	it("reads a stored picture only in its own shape", () => {
		expect(parsePictureData({ ...data, url: "x" })).toEqual(data);
		expect(parsePictureData({ ...data, width: 0 })).toBeNull();
		expect(parsePictureData(null)).toBeNull();
	});
});
