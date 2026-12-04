import { describe, expect, test } from "bun:test";
import { ApiError } from "@/src/lib/api-error";
import { buildPostPayload } from "../post-payload";
import {
	MAX_PHOTO_BYTES,
	MAX_PHOTOS_PER_POST,
	type PendingPhoto,
	pickPhotos,
	uploadProblem,
} from "./photo-rules";

function image(name: string, bytes = 1024, type = "image/png"): File {
	return new File([new Uint8Array(bytes)], name, { type });
}

function ready(id: string, alt = ""): PendingPhoto {
	return {
		alt,
		id,
		key: `photo-${id}`,
		name: `${id}.png`,
		preview: `blob:${id}`,
		status: "ready",
	};
}

describe("picking photos", () => {
	test("a fifth photo is refused with a clear message", () => {
		const { accepted, problem } = pickPhotos([image("fifth.png")], 4);
		expect(accepted).toEqual([]);
		expect(problem).toContain(`up to ${MAX_PHOTOS_PER_POST} photos`);
	});

	test("picking past the limit keeps what fits and says how many were left out", () => {
		const files = [image("a.png"), image("b.png"), image("c.png")];
		const { accepted, problem } = pickPhotos(files, 2);
		expect(accepted.map((file) => file.name)).toEqual(["a.png", "b.png"]);
		expect(problem).toContain("1 was left out");
	});

	test("a file over 10 MB is refused by name, the rest still go", () => {
		const big = image("huge.png", MAX_PHOTO_BYTES + 1);
		const small = image("small.jpg", 2048, "image/jpeg");
		const { accepted, problem } = pickPhotos([big, small], 0);
		expect(accepted).toEqual([small]);
		expect(problem).toBe("huge.png is over 10 MB.");
	});

	test("a file that is not a JPEG, PNG, WebP or GIF is refused", () => {
		const { accepted, problem } = pickPhotos(
			[image("logo.svg", 300, "image/svg+xml")],
			0
		);
		expect(accepted).toEqual([]);
		expect(problem).toContain(
			"logo.svg is not a JPEG, PNG, WebP or GIF photo."
		);
	});

	test("four good photos all go", () => {
		const files = ["a", "b", "c", "d"].map((n) =>
			image(`${n}.webp`, 10, "image/webp")
		);
		expect(pickPhotos(files, 0)).toEqual({ accepted: files, problem: null });
	});
});

describe("upload problems", () => {
	test("each refusal of the server reads as plain words", () => {
		expect(uploadProblem(new ApiError(400, "/x"))).toContain(
			"could not be used"
		);
		expect(uploadProblem(new ApiError(409, "/x"))).toContain("builder profile");
		expect(uploadProblem(new ApiError(429, "/x"))).toContain("Try again later");
		expect(uploadProblem(new ApiError(503, "/x"))).toContain("not available");
		expect(uploadProblem(new Error("network"))).toContain("did not upload");
	});
});

describe("the post payload", () => {
	const draft = {
		markdown: "Shipped the **new** desk #setup",
		text: "Shipped the new desk #setup",
	};

	test("sends the uploaded photos in order, with their trimmed descriptions", () => {
		const payload = buildPostPayload({
			draft,
			photos: [ready("one", "  My desk at night "), ready("two")],
			projectId: "",
			type: "build-update",
		});
		expect(payload).toEqual({
			attachments: [{ alt: "My desk at night", id: "one" }, { id: "two" }],
			body: draft.markdown,
			projectId: undefined,
			tags: ["setup"],
			type: "build-update",
		});
	});

	test("leaves out photos that have not uploaded", () => {
		const uploading: PendingPhoto = {
			alt: "",
			key: "photo-x",
			name: "x.png",
			preview: "blob:x",
			status: "uploading",
		};
		const payload = buildPostPayload({
			draft,
			photos: [uploading, ready("two")],
			projectId: "p1",
			type: "launch",
		});
		expect(payload.attachments).toEqual([{ id: "two" }]);
		expect(payload.projectId).toBe("p1");
	});

	test("a post without photos sends no attachments at all", () => {
		const payload = buildPostPayload({
			draft,
			photos: [],
			projectId: "",
			type: "discussion",
		});
		expect("attachments" in payload).toBe(false);
	});
});
