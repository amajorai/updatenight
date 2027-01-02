// Uses the site's own select and date fields (SelectField and DateField in
// packages/ui) the way a person does: opens the list and presses a choice,
// next to the field or in the bottom drawer of a phone, or types a date.
//
// `field` is a locator of what the label points at: the button of a select,
// such as page.getByLabel("Format"), or the text field of a date.

/** A click or words from before React took over are lost: try again after. */
const TRY_MS = 2000;
const TRIES = 8;

const OWN_BOX =
	"xpath=ancestor::*[@data-slot='select-field' or @data-slot='date-field'][1]";

const quoted = JSON.stringify;

/** The button of a select. Its open list has the same name; this has not. */
const triggerOf = (field) =>
	field.and(field.page().locator("[data-slot=select-trigger]"));

const listOn = (page) => page.locator("[data-slot=option-list]:visible").last();

/** The button of the select whose value a form sends under this name. */
export const selectNamed = (scope, name) =>
	scope.locator(
		`[data-slot=select-field]:has(input[name=${quoted(name)}]) [data-slot=select-trigger]`
	);

/** The input nobody sees that carries the value of a select or a date. */
export const valueInput = (field) =>
	field.locator(`${OWN_BOX}//input[@data-slot='form-value']`);

/** What is picked now: the value, not the words on the button. */
export const pickedValue = (field) =>
	triggerOf(field).getAttribute("data-value");

/** One choice of an open list. */
export const optionOf = (list, value) =>
	list.locator(`[role=option][data-value=${quoted(value)}]`);

/** Opens the list of a select and gives it. */
export async function openOptions(field) {
	const list = listOn(field.page());
	for (let left = TRIES; ; left -= 1) {
		if (!(await list.isVisible())) {
			await triggerOf(field).click();
		}
		try {
			await list.waitFor({ timeout: TRY_MS });
			return list;
		} catch (error) {
			if (left <= 1) {
				throw error;
			}
		}
	}
}

/** Waits until no list is open, also not on its way out. */
export const optionsGone = (page) =>
	page.locator("[data-slot=option-list]").waitFor({ state: "detached" });

/**
 * Picks a choice by its value, or by its words: pickOption(field, "shop"),
 * pickOption(field, { label: "Shop" }).
 */
export async function pickOption(field, choice) {
	const page = field.page();
	const list = await openOptions(field);
	const option =
		typeof choice === "string"
			? optionOf(list, choice)
			: list.getByRole("option", { exact: true, name: choice.label });
	const value = await option.getAttribute("data-value");
	await option.click();
	await optionsGone(page);
	await triggerOf(field)
		.and(page.locator(`[data-value=${quoted(value)}]`))
		.waitFor();
}

/** Every choice of a select, in order. Opens the list and closes it again. */
export async function readOptions(field) {
	const list = await openOptions(field);
	const options = await list.locator("[role=option]").evaluateAll((all) =>
		all.map((option) => ({
			disabled: option.getAttribute("aria-disabled") === "true",
			label: option.textContent.trim(),
			value: option.dataset.value,
		}))
	);
	await field.page().keyboard.press("Escape");
	await optionsGone(field.page());
	return options;
}

/**
 * Types into a date field, as "12 Dec 2030, 19:30" or "2030-12-12T19:30",
 * waits until the field understood it, and gives its value. "" empties it.
 */
export async function typeDate(field, text) {
	for (let left = TRIES; left > 0; left -= 1) {
		await field.fill(text);
		const until = Date.now() + TRY_MS;
		while (Date.now() < until) {
			const value = await valueInput(field).inputValue();
			if (Boolean(value) === Boolean(text)) {
				return value;
			}
			await field.page().waitForTimeout(50);
		}
	}
	throw new Error(`the date field does not understand "${text}"`);
}
