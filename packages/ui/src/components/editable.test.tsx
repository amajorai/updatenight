import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import {
	Editable,
	EditableField,
	type EditableState,
	editKey,
	typedName,
} from "./editable";

const IME = 229;
const press = (key: string, keyCode = 0, isComposing = false) =>
	editKey({ isComposing, key, keyCode });

describe("the keys of a name that is edited", () => {
	test("Enter saves and Escape puts the old name back", () => {
		expect(press("Enter", 13)).toBe("save");
		expect(press("Escape", 27)).toBe("cancel");
	});

	test("Enter and Escape inside a word of an input method are its own", () => {
		expect(press("Enter", 13, true)).toBe("compose");
		expect(press("Escape", 27, true)).toBe("compose");
		// Safari ends the word first and only marks the key code.
		expect(press("Enter", IME)).toBe("compose");
	});

	test("every other key is typed", () => {
		for (const key of ["a", " ", "Tab", "ArrowLeft", "F2", "Backspace"]) {
			expect(press(key)).toBeNull();
		}
	});
});

describe("a typed name", () => {
	test("is saved without the spaces around it", () => {
		expect(typedName("  Work  ", "Home")).toEqual({
			name: "Work",
			step: "save",
		});
	});

	test("becomes one line", () => {
		expect(typedName("Work \r\n and play\n", "Home").name).toBe(
			"Work and play"
		);
	});

	test("is refused when nothing is left of it, and the old one stays", () => {
		expect(typedName("", "Home")).toEqual({ name: "Home", step: "refuse" });
		expect(typedName(" \n ", "Home").step).toBe("refuse");
	});

	test("may stay empty when there was none yet", () => {
		expect(typedName(" ", "").step).toBe("nothing");
		expect(typedName("Work", "")).toEqual({ name: "Work", step: "save" });
	});

	test("is not sent when it did not change", () => {
		expect(typedName(" Home ", "Home").step).toBe("nothing");
	});
});

const edit: EditableState = {
	editing: true,
	end: () => Promise.resolve(),
	label: "Folder name",
	maxLength: 100,
	opener: {
		"aria-keyshortcuts": "F2",
		onKeyDown: () => undefined,
		ref: () => undefined,
	},
	saving: false,
	shown: "Work",
	start: () => undefined,
};

describe("the parts of a name that changes in place", () => {
	test("the text is a button that says F2 works", () => {
		const html = renderToStaticMarkup(
			<Editable
				label="Folder name"
				maxLength={100}
				onSave={() => Promise.resolve(true)}
				value="Work"
			/>
		);
		expect(html).toStartWith("<button");
		expect(html).toContain('aria-keyshortcuts="F2"');
		expect(html).toContain(">Work</button>");
	});

	test("the field has a name, the old text and a limit", () => {
		const html = renderToStaticMarkup(<EditableField edit={edit} />);
		expect(html).toContain("<input");
		expect(html).toContain('aria-label="Folder name"');
		expect(html).toContain('maxLength="100"');
		expect(html).toContain('value="Work"');
	});

	test("a text of more lines gets a field of more lines", () => {
		const html = renderToStaticMarkup(<EditableField edit={edit} multiline />);
		expect(html).toContain("<textarea");
		expect(html).toContain(">Work</textarea>");
	});

	test("the field is never under 16px on a phone, which would zoom", () => {
		expect(renderToStaticMarkup(<EditableField edit={edit} />)).toContain(
			"max-sm:[font-size:max(16px,1em)]"
		);
	});
});
