"use client";

import { useForm } from "@tanstack/react-form";
import { AuthFormField } from "@updatenight/ui/components/auth-form-field";
import {
	AuthFormLayout,
	AuthSubmitButton,
} from "@updatenight/ui/components/auth-form-layout";
import { Button } from "@updatenight/ui/components/button";
import { passwordLinkSchema } from "@updatenight/ui/lib/auth-form-schema";
import { useState } from "react";
import { toast } from "sonner";
import { authPageHref, useAuthPage } from "@/src/hooks/use-auth-page";
import { AUTH_DIALOG_LABELS } from "@/src/lib/auth-dialog-route";
import { requireConnection } from "@/src/lib/offline/use-online";
import { requestPasswordLink } from "@/src/lib/password-link";
import { withCheckToken } from "@/src/lib/turnstile";
import { AuthLink } from "./auth-dialog";
import { BarePageHeader } from "./bare-page-header";
import { ConnectionNotice } from "./offline/offline-indicator";
import { useTurnstile } from "./turnstile-widget";

/**
 * "Forgot password": mails a link to choose a new password. It is also how
 * an account made with GitHub or Google gets a password.
 */
export default function ForgotPasswordForm() {
	const { online, pending, redirect } = useAuthPage();
	const [sentTo, setSentTo] = useState<string | null>(null);
	// Cloudflare Turnstile; nothing in a build without a site key.
	const captcha = useTurnstile();
	const form = useForm({
		defaultValues: { email: "" },
		onSubmit: async ({ value }) => {
			if (!requireConnection()) {
				return;
			}
			const blocked = captcha.blocker();
			if (blocked) {
				toast.error(blocked);
				return;
			}
			const email = value.email.trim();
			const failure = await withCheckToken(captcha, (token) =>
				requestPasswordLink(email, token, redirect)
			);
			if (failure) {
				toast.error(failure);
				return;
			}
			setSentTo(email);
		},
		validators: { onSubmit: passwordLinkSchema },
	});

	return (
		<AuthFormLayout
			header={
				<BarePageHeader
					subtitle="We email you a link to choose a new one."
					title={AUTH_DIALOG_LABELS["forgot-password"]}
				/>
			}
			notice={
				<>
					{sentTo ? (
						<PasswordLinkSent email={sentTo} onAgain={() => setSentTo(null)} />
					) : null}
					<ConnectionNotice className="mb-3" what="Sending the link" />
				</>
			}
			onSubmit={() => form.handleSubmit()}
			pending={pending}
			renderSwitchLink={(props) => (
				<AuthLink href={authPageHref("/login", redirect)} {...props} />
			)}
			switchLabel="Sign in"
			switchPrompt="Remembered it?"
		>
			{sentTo ? null : (
				<>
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

					{captcha.widget}

					<form.Subscribe
						selector={(state) => ({
							canSubmit: state.canSubmit,
							isSubmitting: state.isSubmitting,
						})}
					>
						{({ canSubmit, isSubmitting }) => (
							<AuthSubmitButton
								busyLabel="Sending..."
								disabled={!(canSubmit && online) || isSubmitting}
								label="Email me the link"
								submitting={isSubmitting}
							/>
						)}
					</form.Subscribe>
				</>
			)}
		</AuthFormLayout>
	);
}

/** Shown after the request: the same words whether or not an account has the address. */
export function PasswordLinkSent({
	email,
	onAgain,
}: {
	email: string;
	onAgain: () => void;
}) {
	return (
		<div
			className="mb-3 space-y-3 rounded-lg bg-frame px-4 py-3 text-sm"
			data-testid="password-link-sent"
			role="status"
		>
			<p className="font-medium text-foreground">Check your inbox</p>
			<p className="text-muted-foreground">
				If an account uses <span className="text-foreground">{email}</span>, a
				link to choose a password is on its way. It works for 1 hour.
			</p>
			<Button onClick={onAgain} size="sm" type="button" variant="outline">
				Use another address
			</Button>
		</div>
	);
}
