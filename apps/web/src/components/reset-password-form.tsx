"use client";

import { useForm } from "@tanstack/react-form";
import { AuthFormField } from "@updatenight/ui/components/auth-form-field";
import {
	AuthFormLayout,
	AuthSubmitButton,
} from "@updatenight/ui/components/auth-form-layout";
import { newPasswordSchema } from "@updatenight/ui/lib/auth-form-schema";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { authPageHref, useAuthPage } from "@/src/hooks/use-auth-page";
import { authClient } from "@/src/lib/auth-client";
import { AUTH_DIALOG_LABELS } from "@/src/lib/auth-dialog-route";
import { authRequestError } from "@/src/lib/auth-errors";
import { purgeUserData } from "@/src/lib/offline/messages";
import { requireConnection } from "@/src/lib/offline/use-online";
import { AuthLink } from "./auth-dialog";
import { AuthErrorPanel } from "./auth-error-notice";
import { BarePageHeader } from "./bare-page-header";
import { ConnectionNotice } from "./offline/offline-indicator";

const LINK_CLASS = "text-primary underline-offset-4 hover:underline";

/**
 * The page the emailed password link opens. The server sends the visitor
 * here with ?token when the link is good and with ?error when it is not.
 */
export default function ResetPasswordForm() {
	const { online, pending, redirect } = useAuthPage();
	const signInHref = authPageHref("/login", redirect);
	const params = useSearchParams();
	const token = params.get("token");
	const usable = Boolean(token) && !params.get("error");

	const form = useForm({
		defaultValues: { password: "", repeat: "" },
		onSubmit: async ({ value }) => {
			if (!(token && requireConnection())) {
				return;
			}
			const failure = "The password could not be saved. Try again in a moment.";
			try {
				const { error } = await authClient.resetPassword({
					newPassword: value.password,
					token,
				});
				if (error) {
					toast.error(authRequestError(error, failure));
					return;
				}
			} catch {
				toast.error(failure);
				return;
			}
			toast.success("Password saved. Sign in with it.");
			// Saving signs every device out, this one too: what was kept for
			// offline use belongs to the visitor before.
			await purgeUserData();
			window.location.href = signInHref;
		},
		validators: { onSubmit: newPasswordSchema },
	});

	return (
		<AuthFormLayout
			header={
				<BarePageHeader
					subtitle="It replaces the old one and signs out every device."
					title={AUTH_DIALOG_LABELS["reset-password"]}
				/>
			}
			notice={
				usable ? (
					<ConnectionNotice className="mb-3" what="Saving the password" />
				) : (
					<ExpiredPasswordLink redirect={redirect} />
				)
			}
			onSubmit={() => form.handleSubmit()}
			pending={pending}
			renderSwitchLink={(props) => <AuthLink href={signInHref} {...props} />}
			switchLabel="Sign in"
			switchPrompt="Back to"
		>
			{usable ? (
				<>
					<form.Field name="password">
						{(field) => (
							<AuthFormField
								autoComplete="new-password"
								field={field}
								placeholder="New password"
								type="password"
							/>
						)}
					</form.Field>

					<form.Field name="repeat">
						{(field) => (
							<AuthFormField
								autoComplete="new-password"
								field={field}
								placeholder="New password again"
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
								busyLabel="Saving..."
								disabled={!(canSubmit && online) || isSubmitting}
								label="Save password"
								submitting={isSubmitting}
							/>
						)}
					</form.Subscribe>
				</>
			) : null}
		</AuthFormLayout>
	);
}

/** Shown in place of the form when the link is missing, used or too old. */
export function ExpiredPasswordLink({ redirect }: { redirect?: string }) {
	return (
		<div className="space-y-3">
			<AuthErrorPanel
				className=""
				message={authRequestError(
					{ code: "INVALID_TOKEN" },
					"This password link does not work."
				)}
			/>
			<p className="text-sm">
				<AuthLink
					className={LINK_CLASS}
					href={authPageHref("/forgot-password", redirect)}
				>
					Email me a new link
				</AuthLink>
			</p>
		</div>
	);
}
