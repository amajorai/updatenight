import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { ApiError } from "@/src/lib/api-error";
import { buildPostPayload } from "../post-payload";
import { photosFlagOn } from "./photo-flag";
import {
	keptPhotosOf,
	MAX_PHOTO_BYTES,
	MAX_PHOTOS_PER_POST,
	movePhoto,
	type PendingPhoto,
	pastedPhotos,
	pickPhotos,
	uploadProblem,
} from "./photo-rules";
import { PhotoStrip } from "./photo-strip";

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

function clipboard(text: string, ...files: File[]) {
	return {
		files: files as unknown as FileList,
		getData: (type: string) => (type === "text/plain" ? text : ""),
	};
}

describe("a paste", () => {
	test("of table cells keeps the words, not the picture of them", () => {
		const cells = clipboard("Plan\tPrice\r\nPro\t10", image("image.png"));
		expect(pastedPhotos(cells)).toEqual([]);
	});

	test("of a picture or a file from a folder adds the photo", () => {
		const shot = image("image.png");
		expect(pastedPhotos(clipboard("", shot))).toEqual([shot]);
		const address = "https://example.test/cat.png";
		expect(pastedPhotos(clipboard(address, shot))).toEqual([shot]);
		const [one, two] = [image("one.png"), image("two.png")];
		expect(pastedPhotos(clipboard("one.png\ntwo.png", one, two))).toEqual([
			one,
			two,
		]);
	});
});

function uploading(id: string, progress: number): PendingPhoto {
	return {
		alt: "",
		key: `photo-${id}`,
		name: `${id}.png`,
		preview: `blob:${id}`,
		progress,
		status: "uploading",
	};
}

describe("the photos flag", () => {
	test("is off when NEXT_PUBLIC_POST_PHOTOS is unset or not exactly 1", () => {
		for (const value of [undefined, "", "0", "true", "yes", " 1"]) {
			expect(photosFlagOn(value)).toBe(false);
		}
	});

	test("is on only for 1", () => {
		expect(photosFlagOn("1")).toBe(true);
	});
});

describe("the photo row in the composer", () => {
	test("shows thumbnails in one row with a remove button each, and no big alt field", () => {
		const html = renderToStaticMarkup(
			<PhotoStrip
				onAlt={() => undefined}
				onMove={() => undefined}
				onRemove={() => undefined}
				photos={[ready("one", "My desk"), uploading("two", 0.25)]}
				problem={null}
			/>
		);
		expect(html.match(/<li /g)?.length).toBe(2);
		expect(html).toContain('aria-label="Remove photo 1"');
		expect(html).toContain('aria-label="Remove photo 2"');
		expect(html).toContain('aria-label="Photo 1: edit its description"');
		expect(html).toContain('aria-label="Photo 2: add its description"');
		expect(html).toContain('aria-expanded="false"');
		expect(html).not.toContain("<input");
		// The described photo carries a small mark.
		expect(html.match(/>ALT</g)?.length).toBe(1);
	});

	test("a photo dims while it uploads and fills in as it goes, with no spinner", () => {
		const html = renderToStaticMarkup(
			<PhotoStrip
				onAlt={() => undefined}
				onMove={() => undefined}
				onRemove={() => undefined}
				photos={[uploading("one", 0.25), ready("two")]}
				problem={null}
			/>
		);
		expect(html).toContain("height:75%");
		expect(html).toContain("height:0%");
		expect(html).not.toContain("animate-spin");
	});

	test("a failed upload and a refused file say so", () => {
		const failed: PendingPhoto = {
			alt: "",
			error: "Photo uploads are not available right now.",
			key: "photo-f",
			name: "f.png",
			preview: "blob:f",
			status: "failed",
		};
		const html = renderToStaticMarkup(
			<PhotoStrip
				onAlt={() => undefined}
				onMove={() => undefined}
				onRemove={() => undefined}
				photos={[failed]}
				problem="huge.png is over 8 MB."
			/>
		);
		expect(html).toContain("f.png: Photo uploads are not available right now.");
		expect(html).toContain("huge.png is over 8 MB.");
		expect(html).toContain("height:100%");
	});
});

describe("the photos a draft keeps", () => {
	const URL_ONE = "https://files.example.test/one.png";

	test("keeps finished uploads, with their description", () => {
		const one: PendingPhoto = {
			...ready("one", "My desk"),
			id: "one",
			status: "ready",
			url: URL_ONE,
		};
		expect(keptPhotosOf([one])).toEqual({
			kept: [{ alt: "My desk", id: "one", name: "one.png", url: URL_ONE }],
			lost: false,
		});
		expect(keptPhotosOf([{ ...one, saved: true }]).kept[0]?.saved).toBe(true);
	});

	test("says so when an upload had not finished", () => {
		expect(keptPhotosOf([uploading("two", 0.5)])).toEqual({
			kept: [],
			lost: true,
		});
	});

	test("keeps nothing of an empty strip, and nothing is lost", () => {
		expect(keptPhotosOf([])).toEqual({ kept: [], lost: false });
	});
});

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

	test("a file over 8 MB is refused by name, the rest still go", () => {
		const big = image("huge.png", MAX_PHOTO_BYTES + 1);
		const small = image("small.jpg", 2048, "image/jpeg");
		const { accepted, problem } = pickPhotos([big, small], 0);
		expect(accepted).toEqual([small]);
		expect(problem).toBe("huge.png is over 8 MB.");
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

describe("the order of photos", () => {
	const row = [ready("one"), ready("two"), ready("three")];
	const names = (list: PendingPhoto[]) => list.map((photo) => photo.name);
	const [first, second, third] = names(row) as [string, string, string];

	test("a photo moves one place and the rest close up", () => {
		const key = row[1]?.key ?? "";
		expect(names(movePhoto(row, key, -1))).toEqual([second, first, third]);
		expect(names(movePhoto(row, key, 1))).toEqual([first, third, second]);
	});

	test("nothing moves past the ends, and an unknown photo moves nothing", () => {
		expect(movePhoto(row, row[0]?.key ?? "", -1)).toEqual(row);
		expect(movePhoto(row, row[2]?.key ?? "", 1)).toEqual(row);
		expect(movePhoto(row, "gone", 1)).toEqual(row);
	});
});

describe("upload problems", () => {
	test("each refusal of the server reads as plain words", () => {
		expect(uploadProblem(new ApiError(400, "/x"))).toContain(
			"could not be used"
		);
		expect(uploadProblem(new ApiError(409, "/x"))).toContain("public profile");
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
		const payload = buildPostPayload({
			draft,
			photos: [uploading("x", 0.5), ready("two")],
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
