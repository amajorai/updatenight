"use client";

import { type RefObject, useEffect, useRef, useState } from "react";

/**
 * The value of a field the browser does not know (a select, a date): kept in
 * a real input nobody sees, so forms read it, check it and hear it change
 * exactly as they did with the browser's own fields.
 */

/** Writes a value the way a person does, so every listener hears of it. */
function writeValue(input: HTMLInputElement, value: string) {
	const setter = Object.getOwnPropertyDescriptor(
		HTMLInputElement.prototype,
		"value"
	)?.set;
	setter?.call(input, value);
	input.dispatchEvent(new Event("input", { bubbles: true }));
	input.dispatchEvent(new Event("change", { bubbles: true }));
}

/**
 * The value, held by the parent (`value`) or by the field itself
 * (`defaultValue`), and the input that carries it.
 */
export function useFormValue({
	defaultValue,
	onValueChange,
	value: given,
}: {
	defaultValue: string;
	onValueChange?: (value: string) => void;
	value?: string;
}) {
	const [own, setOwn] = useState(defaultValue);
	const input = useRef<HTMLInputElement>(null);
	const value = given ?? own;

	// A reset form goes back to what it started with.
	useEffect(() => {
		const form = input.current?.form;
		if (!form) {
			return;
		}
		const reset = () => setOwn(defaultValue);
		form.addEventListener("reset", reset);
		return () => form.removeEventListener("reset", reset);
	}, [defaultValue]);

	return {
		input,
		/** For FormValue: the input changed. */
		onInput: (next: string) => {
			setOwn(next);
			onValueChange?.(next);
		},
		set: (next: string) => {
			if (input.current && next !== value) {
				writeValue(input.current, next);
			}
		},
		value,
	};
}

export function FormValue({
	disabled,
	field,
	focusRef,
	form,
	name,
	required,
}: {
	disabled?: boolean;
	field: ReturnType<typeof useFormValue>;
	/** Gets the focus when the form points at this value. */
	focusRef: RefObject<HTMLElement | null>;
	form?: string;
	name?: string;
	required?: boolean;
}) {
	return (
		<input
			aria-hidden="true"
			className="pointer-events-none absolute inset-x-3 bottom-0 h-px min-w-0 opacity-0"
			data-slot="form-value"
			disabled={disabled}
			form={form}
			name={name}
			onChange={(event) => field.onInput(event.target.value)}
			onFocus={() => focusRef.current?.focus()}
			ref={field.input}
			required={required}
			tabIndex={-1}
			type="text"
			value={field.value}
		/>
	);
}
