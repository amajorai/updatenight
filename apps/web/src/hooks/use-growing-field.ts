"use client";

import { type RefObject, useLayoutEffect } from "react";

/** Whether CSS grows a field with its text (`field-sizing: content`). */
function cssGrowsFields(): boolean {
	return CSS.supports("field-sizing", "content");
}

type Field = Pick<HTMLTextAreaElement, "scrollHeight"> & {
	style: Pick<CSSStyleDeclaration, "height">;
};

/** Sets the height of a field to that of its text, up to `max` px. */
export function fitField(field: Field, max: number): void {
	field.style.height = "auto";
	field.style.height = `${Math.min(field.scrollHeight, max)}px`;
}

/**
 * Grows a message box with its text in browsers that cannot do it in CSS. The
 * field also needs the class `field-sizing-content` and a max height; where
 * the browser knows that class, this measures nothing.
 */
export function useGrowingField(
	field: RefObject<HTMLTextAreaElement | null>,
	text: string,
	max: number
): void {
	// biome-ignore lint/correctness/useExhaustiveDependencies: the field grows with its text
	useLayoutEffect(() => {
		if (field.current && !cssGrowsFields()) {
			fitField(field.current, max);
		}
	}, [field, max, text]);
}
