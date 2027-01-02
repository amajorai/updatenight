"use client";

import { DateField } from "@updatenight/ui/components/date-field";
import { Input } from "@updatenight/ui/components/input";
import type { ReactNode } from "react";
import type { DealField } from "@/src/lib/deals-admin";
import { FieldError } from "../../campaigns/deal-pickers";

interface FieldProps {
	error?: string;
	field: DealField;
	hint?: string;
	label: string;
	onChange: (value: string) => void;
	value: string;
}

/** The ids of a field's hint and error, for the field to point at. */
function describedBy({ error, field, hint }: FieldProps): string | undefined {
	return (
		[hint && `deal-${field}-hint`, error && `deal-${field}-error`]
			.filter(Boolean)
			.join(" ") || undefined
	);
}

/** A field with its label above it, and its hint and error below. */
function FieldBox({
	children,
	error,
	field,
	hint,
	label,
}: FieldProps & { children: ReactNode }) {
	const id = `deal-${field}`;
	return (
		<div className="flex flex-col gap-1">
			<label className="text-muted-foreground text-xs" htmlFor={id}>
				{label}
			</label>
			{children}
			{hint ? (
				<p className="text-muted-foreground text-xs" id={`${id}-hint`}>
					{hint}
				</p>
			) : null}
			<FieldError id={`${id}-error`} message={error} />
		</div>
	);
}

export function TextField({
	maxLength,
	type = "text",
	...props
}: FieldProps & { maxLength?: number; type?: "number" | "text" | "url" }) {
	return (
		<FieldBox {...props}>
			<Input
				aria-describedby={describedBy(props)}
				aria-invalid={Boolean(props.error)}
				id={`deal-${props.field}`}
				maxLength={maxLength}
				onChange={(event) => props.onChange(event.target.value)}
				type={type}
				value={props.value}
			/>
		</FieldBox>
	);
}

/** A day and a time, in the viewer's time zone. */
export function DateTimeField(props: FieldProps) {
	return (
		<FieldBox {...props}>
			<DateField
				aria-describedby={describedBy(props)}
				aria-invalid={Boolean(props.error)}
				id={`deal-${props.field}`}
				onValueChange={props.onChange}
				value={props.value}
				withTime
			/>
		</FieldBox>
	);
}
