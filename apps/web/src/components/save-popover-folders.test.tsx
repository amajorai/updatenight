import { describe, expect, test } from "bun:test";
import { PathnameContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { renderToStaticMarkup } from "react-dom/server";
import type { SaveFailure } from "@/src/actions/save-actions";
import { NotSaved } from "./save-popover-folders";
import {
	getSavePopoverDescription,
	getSavePopoverTitle,
} from "./save-popover-messages";

/** The attribute, not the `disabled:` classes every button has. */
const DISABLED = /<button[^>]* disabled=""/;
const nothing = () => undefined;

function panel(error: SaveFailure | null, saving = false) {
	return renderToStaticMarkup(
		<PathnameContext.Provider value="/tools">
			<NotSaved
				error={error}
				onLeave={nothing}
				onSaveAgain={nothing}
				saving={saving}
			/>
		</PathnameContext.Provider>
	);
}

describe("the panel of an entry that is not saved", () => {
	test("one removed elsewhere can be saved again, with no word of signing in", () => {
		expect(getSavePopoverTitle(false, "removed")).toBe("No longer saved");
		expect(getSavePopoverDescription(false, "removed")).toBe(
			"It was taken out of Saved"
		);
		const html = panel("removed");
		expect(html).toContain("Save again</button>");
		expect(html).not.toContain("Sign in");
		expect(html).not.toContain("<a ");
	});

	test("Save again can not be pressed twice", () => {
		expect(panel("removed")).not.toMatch(DISABLED);
		expect(panel("removed", true)).toMatch(DISABLED);
	});

	test("only a signed-out person is asked to sign in", () => {
		expect(getSavePopoverTitle(false, "sign-in")).toBe("Add to Saved");
		const html = panel("sign-in");
		expect(html).toContain('href="/login?redirect=%2Ftools');
		expect(html).not.toContain("Save again");
	});

	test("a save that failed asks for neither", () => {
		const html = panel("unavailable");
		expect(html).not.toContain("Sign in");
		expect(html).not.toContain("Save again");
	});

	test("the limit of a plan leads to the plans", () => {
		expect(panel("limit")).toContain('href="/pricing"');
	});

	test("a saved entry keeps its title whatever went wrong", () => {
		expect(getSavePopoverTitle(true, "unavailable")).toBe("Added to Saved");
	});
});
