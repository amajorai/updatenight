import { describe, expect, test } from "bun:test";
import {
	edited,
	insertCode,
	insertEmoji,
	insertImage,
	insertLink,
	type Selected,
	type TextEdit,
	toggleLines,
	toggleMark,
	webAddress,
} from "./article-edits";

/** The text with [ and ] where the selection starts and ends. */
function pick(marked: string): Selected {
	const start = marked.indexOf("[");
	const end = marked.indexOf("]") - 1;
	return { end, start, text: marked.replace("[", "").replace("]", "") };
}

function after(selected: Selected, edit: TextEdit) {
	const text = edited(selected.text, edit);
	return {
		picked: text.slice(edit.selectStart, edit.selectEnd),
		text,
	};
}

describe("toggleMark", () => {
	test("marks the words, not the spaces round them, and takes it off", () => {
		const one = pick("a[ word ]b");
		const on = toggleMark(one, "**", "bold");
		expect(after(one, on)).toEqual({ picked: "word", text: "a **word** b" });
		const two = {
			end: on.selectEnd,
			start: on.selectStart,
			text: edited(one.text, on),
		};
		expect(after(two, toggleMark(two, "**", "bold"))).toEqual({
			picked: "word",
			text: "a word b",
		});
	});

	test("with nothing selected it writes words to type over", () => {
		const one = pick("a []");
		expect(after(one, toggleMark(one, "_", "italic"))).toEqual({
			picked: "italic",
			text: "a _italic_",
		});
	});
});

describe("toggleLines", () => {
	test("styles each selected line, and makes them plain again", () => {
		const one = pick("top\na[b\n\ncd]\nend");
		const on = toggleLines(one, "numbers");
		expect(after(one, on).text).toBe("top\n1. ab\n\n2. cd\nend");
		const two = {
			end: on.selectEnd,
			start: on.selectStart,
			text: edited(one.text, on),
		};
		expect(after(two, toggleLines(two, "numbers")).text).toBe(one.text);
	});

	test("one style takes the place of another", () => {
		const one = pick("## Ti[]tle");
		const edit = toggleLines(one, "small");
		expect(after(one, edit).text).toBe("### Title");
		expect(edit.selectStart).toBe("### Ti".length);
	});

	test("an empty line can become a list", () => {
		const one = pick("a\n[]");
		const edit = toggleLines(one, "bullets");
		expect(after(one, edit).text).toBe("a\n- ");
		expect(edit.selectStart).toBe("a\n- ".length);
	});
});

describe("blocks and links", () => {
	test("a picture gets an empty line on both sides", () => {
		const one = pick("Before[]After");
		const edit = insertImage(one, { alt: "A [cat]", src: "https://a.test/c" });
		expect(after(one, edit).text).toBe(
			"Before\n\n![A cat](https://a.test/c)\n\nAfter"
		);
	});

	test("code goes round what is selected", () => {
		const one = pick("[const a = 1;]");
		expect(after(one, insertCode(one)).text).toBe("```\nconst a = 1;\n```\n\n");
	});

	test("a link takes the place of the selected words", () => {
		const one = pick("see [docs] now");
		const edit = insertLink(one, { href: "https://a.test/", label: "docs" });
		expect(after(one, edit).text).toBe("see [docs](https://a.test/) now");
	});
});

test("an emoji goes in at the cursor, which ends up after it", () => {
	const words = pick("a [bad] day");
	expect(after(words, insertEmoji(words, "🔥")).text).toBe("a 🔥 day");
	const edit = insertEmoji(pick("go[]od"), "👍🏽");
	expect(edit.insert).toBe("👍🏽");
	expect(edit.selectStart).toBe(2 + "👍🏽".length);
	expect(edit.selectEnd).toBe(edit.selectStart);
});

describe("webAddress", () => {
	test("reads what people type, web addresses only", () => {
		expect(webAddress(" example.test/a ")).toBe("https://example.test/a");
		expect(webAddress("http://example.test")).toBe("http://example.test/");
		expect(webAddress("https://a.test/x_(y)")).toBe("https://a.test/x_%28y%29");
		expect(webAddress("javascript:alert(1)")).toBeNull();
		expect(webAddress("hello")).toBeNull();
		expect(webAddress("")).toBeNull();
	});
});
