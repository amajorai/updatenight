"use client";

import type { DealKind } from "@updatenight/types";
import { Button } from "@updatenight/ui/components/button";
import { Input } from "@updatenight/ui/components/input";
import { type KeyboardEvent, useState } from "react";
import {
	COUNTRY_OPTIONS,
	DEAL_KIND_OPTIONS,
	normalizeCountries,
	toggleCountry,
	WORLDWIDE_CODE,
} from "@/src/lib/deals-admin";

export function kindLabels(kinds: readonly string[]): string {
	return DEAL_KIND_OPTIONS.filter((option) => kinds.includes(option.value))
		.map((option) => option.label)
		.join(", ");
}

/** A small inline error under a form field. */
export function FieldError({ id, message }: { id: string; message?: string }) {
	if (!message) {
		return null;
	}
	return (
		<p className="text-destructive text-xs" id={id}>
			{message}
		</p>
	);
}

/** What went wrong with the whole form, read out when it appears. */
export function FormAlert({ message }: { message: string | null }) {
	return message ? (
		<p
			className="rounded-md bg-destructive/10 px-3 py-2 text-destructive text-sm"
			role="alert"
		>
			{message}
		</p>
	) : null;
}

/** Goes to the first field with an error, once the errors are on the page. */
export function focusFirstError(form: HTMLFormElement) {
	requestAnimationFrame(() =>
		form
			.querySelector<HTMLElement>(
				'[aria-invalid="true"], fieldset[data-invalid] button'
			)
			?.focus()
	);
}

/**
 * Countries multi-select: Worldwide plus common countries as toggle
 * buttons, and a box for any other ISO code. Picking Worldwide clears the
 * rest; picking a country clears Worldwide.
 */
export function CountryPicker({
	id,
	legend,
	invalid,
	onChange,
	value,
}: {
	id: string;
	legend: string;
	invalid?: boolean;
	onChange: (value: string[]) => void;
	value: string[];
}) {
	const [other, setOther] = useState("");
	const extra = value.filter(
		(code) => !COUNTRY_OPTIONS.some((option) => option.value === code)
	);

	function addOther() {
		const [code] = normalizeCountries([other]);
		if (code && !value.includes(code)) {
			onChange(toggleCountry(value, code));
		}
		setOther("");
	}

	function handleOtherKey(event: KeyboardEvent<HTMLInputElement>) {
		if (event.key === "Enter") {
			event.preventDefault();
			// Enter that confirms an IME candidate must not add the country yet.
			if (event.nativeEvent.isComposing || event.keyCode === 229) {
				return;
			}
			addOther();
		}
	}

	return (
		<fieldset
			aria-describedby={invalid ? `${id}-error` : undefined}
			className="flex min-w-0 flex-col gap-2"
			data-invalid={invalid || undefined}
			id={id}
		>
			<legend className="mb-1 text-muted-foreground text-xs">{legend}</legend>
			<div className="flex flex-wrap gap-1.5">
				{[
					...COUNTRY_OPTIONS,
					...extra.map((code) => ({ label: code, value: code })),
				].map((option) => {
					const selected = value.includes(option.value);
					return (
						<Button
							aria-pressed={selected}
							key={option.value}
							onClick={() => onChange(toggleCountry(value, option.value))}
							size="sm"
							type="button"
							variant={selected ? "default" : "secondary"}
						>
							{option.value === WORLDWIDE_CODE
								? option.label
								: `${option.label} (${option.value})`}
						</Button>
					);
				})}
			</div>
			<div className="flex items-center gap-2">
				<Input
					aria-label="Other country code"
					className="w-40"
					maxLength={2}
					onChange={(event) => setOther(event.target.value)}
					onKeyDown={handleOtherKey}
					placeholder="Other code, e.g. FR"
					value={other}
				/>
				<Button onClick={addOther} size="sm" type="button" variant="secondary">
					Add
				</Button>
			</div>
		</fieldset>
	);
}

/** Software and shop as toggle buttons. */
export function KindPicker({
	id,
	legend,
	invalid,
	onChange,
	value,
}: {
	id: string;
	legend: string;
	invalid?: boolean;
	onChange: (value: DealKind[]) => void;
	value: DealKind[];
}) {
	return (
		<fieldset
			aria-describedby={invalid ? `${id}-error` : undefined}
			className="min-w-0"
			data-invalid={invalid || undefined}
			id={id}
		>
			<legend className="mb-1 text-muted-foreground text-xs">{legend}</legend>
			<div className="flex flex-wrap gap-1.5">
				{DEAL_KIND_OPTIONS.map((option) => {
					const selected = value.includes(option.value);
					return (
						<Button
							aria-pressed={selected}
							key={option.value}
							onClick={() =>
								onChange(
									selected
										? value.filter((kind) => kind !== option.value)
										: [...value, option.value]
								)
							}
							size="sm"
							type="button"
							variant={selected ? "default" : "secondary"}
						>
							{option.label}
						</Button>
					);
				})}
			</div>
		</fieldset>
	);
}
