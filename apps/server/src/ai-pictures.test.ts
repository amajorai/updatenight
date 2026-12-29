import { beforeEach, describe, expect, it, mock } from "bun:test";

// The pictures of the chat route: which turns are refused, what the model is
// given, and what a request may say about a picture.

const state = { known: true, on: true };
const picturesForModel = mock(
	async (_userId: string, _chatId: string, ids: string[]) =>
		new Map(
			ids.map((id) => [
				id,
				{ bytes: new Uint8Array([1, 2]), mediaType: "image/png" },
			])
		)
);
const picturesInChat = mock(async () => state.known);
const keepPictures = mock(async () => undefined);
mock.module("@updatenight/api/agent-pictures", () => ({
	chatPicturesOn: () => state.on,
	keepPictures,
	picturesForModel,
	picturesInChat,
}));

const { chatRequestSchema, latestPagePath, modelHistory } = await import(
	"./ai-history.ts"
);
const { keepSentPictures, pictureFiles, pictureRefusal } = await import(
	"./ai-pictures.ts"
);

const A = "a".repeat(24);
const B = "b".repeat(24);
const picture = (id = A, extra: Record<string, unknown> = {}) => ({
	type: "data-chat-picture",
	data: { height: 30, id, width: 40, ...extra },
});
const text = (value: string) => ({ type: "text", text: value });
const page = {
	type: "data-page-context",
	data: { path: "/tools/bun", title: "Bun" },
};
const user = (...parts: unknown[]) => ({ id: "u", role: "user", parts });
const assistant = (...parts: unknown[]) => ({
	id: "a",
	role: "assistant",
	parts,
});
const read = (...messages: unknown[]) =>
	chatRequestSchema.parse({ messages }).messages;
const accepts = (...messages: unknown[]) =>
	chatRequestSchema.safeParse({ messages }).success;

beforeEach(() => {
	state.known = true;
	state.on = true;
	keepPictures.mockClear();
	picturesForModel.mockClear();
	picturesInChat.mockClear();
});

describe("what a request may say", () => {
	it("takes up to four pictures, with or without text and a page", () => {
		expect(accepts(user(picture()))).toBe(true);
		expect(
			accepts(
				user(
					page,
					picture(),
					picture(B),
					picture("c".repeat(24)),
					picture("d".repeat(24)),
					text("Compare them")
				)
			)
		).toBe(true);
		expect(
			accepts(
				user(...["a", "b", "c", "d", "e"].map((x) => picture(x.repeat(24))))
			)
		).toBe(false);
	});

	it("takes an id and a size, never an address or a file", () => {
		expect(
			accepts(user(picture(A, { url: "https://attacker.example/x.png" })))
		).toBe(false);
		expect(accepts(user(picture("../../secret")))).toBe(false);
		expect(accepts(user(picture(A, { width: 0 })))).toBe(false);
		expect(
			accepts(
				user({ type: "file", mediaType: "image/png", url: "data:image/png," })
			)
		).toBe(false);
	});

	it("takes no picture in the name of the assistant", () => {
		expect(
			accepts(user(text("Hi")), assistant(picture()), user(text("And?")))
		).toBe(false);
	});

	it("reads the page of a question that is a picture alone", () => {
		expect(latestPagePath(read(user(page, picture())))).toBe("/tools/bun");
	});
});

describe("which turns are refused", () => {
	it("lets a turn without pictures through and asks nothing", async () => {
		state.on = false;
		expect(
			await pictureRefusal("user", null, read(user(text("Hi"))))
		).toBeNull();
		expect(picturesInChat).not.toHaveBeenCalled();
	});

	it("checks the pictures with the member and the chat", async () => {
		const turn = read(user(picture(), picture(B)));
		expect(await pictureRefusal("user", "chat-0001", turn)).toBeNull();
		expect(picturesInChat).toHaveBeenCalledWith("user", "chat-0001", [A, B]);
		state.known = false;
		expect(await pictureRefusal("user", "chat-0001", turn)).toBe(
			"invalid_pictures"
		);
	});

	it("refuses pictures in a chat that is not saved, and while they are off", async () => {
		const turn = read(user(picture()));
		expect(await pictureRefusal("user", null, turn)).toBe("invalid_pictures");
		state.on = false;
		expect(await pictureRefusal("user", "chat-0001", turn)).toBe(
			"pictures_unavailable"
		);
	});

	it("keeps the pictures of a turn that is saved", async () => {
		await keepSentPictures("user", "chat-0001", read(user(text("Hi"))));
		expect(keepPictures).not.toHaveBeenCalled();
		await keepSentPictures("user", "chat-0001", read(user(picture())));
		expect(keepPictures).toHaveBeenCalledWith("user", "chat-0001", [A]);
	});
});

describe("what the model is given", () => {
	it("asks for the newest pictures first, and answers without them on a failure", async () => {
		const chat = read(
			user(picture(A)),
			assistant(text("A cat.")),
			user(picture(B), text("And this?"))
		);
		await pictureFiles("user", "chat-0001", chat);
		expect(picturesForModel).toHaveBeenCalledWith("user", "chat-0001", [B, A]);
		picturesForModel.mockImplementationOnce(() =>
			Promise.reject(new Error("storage down"))
		);
		expect((await pictureFiles("user", "chat-0001", chat)).size).toBe(0);
		expect((await pictureFiles("user", null, chat)).size).toBe(0);
	});

	it("puts each picture after the text of its turn, once", () => {
		const file = { bytes: new Uint8Array([1, 2]), mediaType: "image/png" };
		const history = modelHistory(
			read(
				user(picture(), text("What is this?")),
				assistant(text("A cat.")),
				user(picture(), text("Sure?"))
			),
			new Map([[A, file]])
		);
		expect(history).toEqual([
			{
				role: "user",
				content: [
					{ type: "text", text: "What is this?" },
					{ type: "image", image: file.bytes, mediaType: "image/png" },
				],
			},
			{ role: "assistant", content: "A cat." },
			{ role: "user", content: "Sure?" },
		]);
	});

	it("says that a picture cannot be seen when it is not given", () => {
		const [message] = modelHistory(read(user(picture())));
		expect(message?.content).toContain("cannot see now");
	});
});
