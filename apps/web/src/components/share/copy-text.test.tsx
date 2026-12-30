import {
	afterEach,
	beforeEach,
	describe,
	expect,
	type Mock,
	spyOn,
	test,
} from "bun:test";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { toast } from "sonner";
import { useCopy } from "./copy-link";
import { copyText } from "./copy-text";

const before = Object.getOwnPropertyDescriptor(navigator, "clipboard");
let refused: Mock<typeof toast.error>;
let dismissed: Mock<typeof toast.dismiss>;

function clipboard(value: unknown) {
	Object.defineProperty(navigator, "clipboard", { configurable: true, value });
}

/** A clipboard that takes the text; returns what it got. */
function allow(): string[] {
	const got: string[] = [];
	clipboard({
		writeText: (text: string) => {
			got.push(text);
			return Promise.resolve();
		},
	});
	return got;
}

function refuse() {
	clipboard({
		writeText: () =>
			Promise.reject(new DOMException("Not allowed", "NotAllowedError")),
	});
}

beforeEach(() => {
	refused = spyOn(toast, "error").mockReturnValue("copy-refused");
	dismissed = spyOn(toast, "dismiss").mockReturnValue("copy-refused");
});

afterEach(() => {
	refused.mockRestore();
	dismissed.mockRestore();
	if (before) {
		Object.defineProperty(navigator, "clipboard", before);
	} else {
		Reflect.deleteProperty(navigator, "clipboard");
	}
});

describe("copyText", () => {
	test("a copy that works shows no message", async () => {
		const got = allow();
		expect(await copyText("bun add harbour")).toBe(true);
		expect(got).toEqual(["bun add harbour"]);
		expect(refused).not.toHaveBeenCalled();
	});

	test("a refused copy says so and holds the text to select", async () => {
		refuse();
		expect(await copyText("bun add harbour")).toBe(false);
		expect(refused).toHaveBeenCalledTimes(1);
		const [message, options] = refused.mock.calls[0] ?? [];
		expect(message).toBe(
			"Could not copy. Select this text and copy it yourself."
		);
		const html = renderToStaticMarkup(options?.description as ReactNode);
		expect(html).toContain("select-all");
		expect(html).toContain(">bun add harbour</span>");
	});

	test("a browser without a clipboard counts as refused", async () => {
		clipboard(undefined);
		expect(await copyText("bun add harbour")).toBe(false);
		expect(refused).toHaveBeenCalledTimes(1);
	});
});

describe("useCopy", () => {
	/** The hook's copy, taken from a drawn button. */
	function copyOf(onCopy: () => void) {
		let copy: () => Promise<boolean> = () => Promise.resolve(false);
		function Button() {
			const state = useCopy("https://example.com", onCopy);
			copy = state.copy;
			return <button type="button">{state.copied ? "Copied" : "Copy"}</button>;
		}
		expect(renderToStaticMarkup(<Button />)).toContain(">Copy</button>");
		return copy;
	}

	test("only a copy that worked is counted", async () => {
		let counted = 0;
		const copy = copyOf(() => {
			counted += 1;
		});
		refuse();
		expect(await copy()).toBe(false);
		expect(counted).toBe(0);
		allow();
		expect(await copy()).toBe(true);
		expect(counted).toBe(1);
	});
});
