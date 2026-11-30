"use client";

import { useForm } from "@tanstack/react-form";
import { AuthFormField } from "@updatenight/ui/components/auth-form-field";
import {
	type AuthFormFrameProps,
	AuthFormLayout,
	AuthSubmitButton,
} from "@updatenight/ui/components/auth-form-layout";
import {
	type SignInValues,
	signInSchema,
} from "@updatenight/ui/lib/auth-form-schema";

/** Email and password sign in form; the app passes the auth call and its page parts. */
export function SignInFormView({
	online = true,
	onSubmit,
	...frame
}: AuthFormFrameProps & {
	onSubmit: (values: SignInValues) => Promise<unknown> | undefined;
}) {
	const form = useForm({
		defaultValues: { email: "", password: "" },
		onSubmit: async ({ value }) => {
			await onSubmit(value);
		},
		validators: { onSubmit: signInSchema },
	});

	return (
		<AuthFormLayout
			{...frame}
			onSubmit={() => form.handleSubmit()}
			switchLabel="Create account"
			switchPrompt="Need an account?"
		>
			<form.Field name="email">
				{(field) => (
					<AuthFormField
						autoComplete="email"
						field={field}
						placeholder="Email"
						type="email"
					/>
				)}
			</form.Field>

			<form.Field name="password">
				{(field) => (
					<AuthFormField
						autoComplete="current-password"
						field={field}
						placeholder="Password"
						type="password"
					/>
				)}
			</form.Field>

			<form.Subscribe
				selector={(state) => ({
					canSubmit: state.canSubmit,
					isSubmitting: state.isSubmitting,
				})}
			>
				{({ canSubmit, isSubmitting }) => (
					<AuthSubmitButton
						busyLabel="Signing in..."
						disabled={!(canSubmit && online) || isSubmitting}
						label="Sign In"
						submitting={isSubmitting}
					/>
				)}
			</form.Subscribe>
		</AuthFormLayout>
	);
}
