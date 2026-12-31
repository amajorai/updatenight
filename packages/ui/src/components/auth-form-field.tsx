"use client";

import { Input } from "@updatenight/ui/components/input";

/** The part of a TanStack Form field api that a text input needs. */
export interface AuthTextFieldApi {
	handleBlur: () => void;
	handleChange: (value: string) => void;
	name: string;
	state: { meta: { errors: readonly unknown[] }; value: string };
}

/**
 * Messages from a field's errors. Schema validators give issue objects (some
 * nested in arrays), plain validators give strings; both are shown once.
 */
export function fieldErrorMessages(errors: readonly unknown[]): string[] {
	const messages = new Set<string>();
	const visit = (error: unknown) => {
		if (Array.isArray(error)) {
			error.forEach(visit);
		} else if (typeof error === "string") {
			if (error) {
				messages.add(error);
			}
		} else if (error && typeof error === "object" && "message" in error) {
			messages.add(String(error.message));
		}
	};
	errors.forEach(visit);
	return [...messages];
}

/** One text input of the sign in and sign up forms, with its errors below. */
export function AuthFormField({
	autoComplete,
	field,
	label,
	lowercase = false,
	placeholder,
	prefix,
	type,
}: {
	autoComplete: string;
	field: AuthTextFieldApi;
	/** What a screen reader calls the input, when the placeholder is an example. */
	label?: string;
	/** Lower-cases what the user types (usernames). */
	lowercase?: boolean;
	placeholder: string;
	/** Text drawn inside the input on the left, for example "@". */
	prefix?: string;
	type?: "email" | "password" | "text";
}) {
	const messages = fieldErrorMessages(field.state.meta.errors);
	const errorId = `${field.name}-error`;
	const input = (
		<Input
			aria-describedby={messages.length > 0 ? errorId : undefined}
			aria-label={label ?? placeholder}
			autoComplete={autoComplete}
			className={prefix ? "pl-7" : undefined}
			id={field.name}
			inputSize="xl"
			name={field.name}
			onBlur={field.handleBlur}
			onChange={(e) =>
				field.handleChange(
					lowercase ? e.target.value.toLowerCase() : e.target.value
				)
			}
			placeholder={placeholder}
			type={type}
			value={field.state.value}
		/>
	);

	return (
		<div className="space-y-1">
			{prefix ? (
				<div className="relative">
					<span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-foreground/60 text-sm">
						{prefix}
					</span>
					{input}
				</div>
			) : (
				input
			)}
			{messages.length > 0 && (
				<div className="space-y-1 text-destructive text-xs" id={errorId}>
					{messages.map((message) => (
						<p key={message}>{message}</p>
					))}
				</div>
			)}
		</div>
	);
}
