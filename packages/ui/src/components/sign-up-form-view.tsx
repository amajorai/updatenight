"use client";

import { useForm } from "@tanstack/react-form";
import { AuthFormField } from "@updatenight/ui/components/auth-form-field";
import {
	type AuthFormFrameProps,
	AuthFormLayout,
	AuthSubmitButton,
} from "@updatenight/ui/components/auth-form-layout";
import {
	type SignUpValues,
	signUpSchema,
} from "@updatenight/ui/lib/auth-form-schema";
import type { ReactNode } from "react";

const fields = signUpSchema.shape;

/** Name, username, email and password sign up form; the app passes the auth call and its page parts. */
export function SignUpFormView({
	captcha,
	consent,
	online = true,
	onSubmit,
	validateOn = "submit",
	...frame
}: AuthFormFrameProps & {
	/** A bot check drawn above the submit button (the web app's Turnstile). */
	captcha?: ReactNode;
	/** The line above the submit button that links the app's terms and privacy policy. */
	consent?: ReactNode;
	onSubmit: (values: SignUpValues) => Promise<unknown> | undefined;
	/**
	 * "submit" checks the whole form when it is sent and keeps the button
	 * usable; "change" checks each field as the user types and keeps the
	 * button disabled until every field is valid.
	 */
	validateOn?: "change" | "submit";
}) {
	const live = validateOn === "change";
	const form = useForm({
		defaultValues: { name: "", username: "", email: "", password: "" },
		onSubmit: async ({ value }) => {
			await onSubmit(value);
		},
		validators: { onSubmit: live ? undefined : signUpSchema },
	});
	const liveCheck = <T,>(schema: T) =>
		live ? { onChange: schema, onSubmit: schema } : undefined;

	return (
		<AuthFormLayout
			{...frame}
			onSubmit={() => form.handleSubmit()}
			switchLabel="Sign in"
			switchPrompt="Already have an account?"
		>
			<form.Field name="name" validators={liveCheck(fields.name)}>
				{(field) => (
					<AuthFormField
						autoComplete="name"
						field={field}
						placeholder="Full name"
					/>
				)}
			</form.Field>

			<form.Field name="username" validators={liveCheck(fields.username)}>
				{(field) => (
					<AuthFormField
						autoComplete="username"
						field={field}
						label="Username"
						lowercase
						placeholder="yourhandle"
						prefix="@"
						type="text"
					/>
				)}
			</form.Field>

			<form.Field name="email" validators={liveCheck(fields.email)}>
				{(field) => (
					<AuthFormField
						autoComplete="email"
						field={field}
						placeholder="Email"
						type="email"
					/>
				)}
			</form.Field>

			<form.Field name="password" validators={liveCheck(fields.password)}>
				{(field) => (
					<AuthFormField
						autoComplete="new-password"
						field={field}
						placeholder="Password"
						type="password"
					/>
				)}
			</form.Field>

			{captcha}

			{consent}

			<form.Subscribe
				selector={(state) => ({
					canSubmit: state.canSubmit,
					isSubmitting: state.isSubmitting,
				})}
			>
				{({ canSubmit, isSubmitting }) => (
					<AuthSubmitButton
						busyLabel="Creating account..."
						disabled={isSubmitting || !online || (live && !canSubmit)}
						label="Create account"
						submitting={isSubmitting}
					/>
				)}
			</form.Subscribe>
		</AuthFormLayout>
	);
}
