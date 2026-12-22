"use client";

import type { TwoStepMethod } from "@updatenight/config/two-step";
import { AuthFormFrameContext } from "@updatenight/ui/components/auth-form-layout";
import { useContext } from "react";
import { type ConfirmAnswer, twoStepFetch } from "@/src/lib/two-step/api";
import { BarePageHeader } from "../bare-page-header";
import { TwoStepConfirmForm } from "./two-step-confirm-form";

/** The server asks for this step only when the account has an app. */
const METHODS: readonly TwoStepMethod[] = ["app", "passkey", "recovery"];

function signInWith(answer: ConfirmAnswer): Promise<unknown> {
	if (answer.method === "passkey") {
		return twoStepFetch("/auth/passkey/verify-authentication", {
			response: answer.response,
		});
	}
	const path = answer.method === "app" ? "verify-totp" : "verify-backup-code";
	return twoStepFetch(`/auth/two-factor/${path}`, { code: answer.code });
}

/** The second step of a sign-in with email address and password. */
export function SignInSecondStep({
	onRestart,
	onSignedIn,
}: {
	/** Back to the email address and password. */
	onRestart: () => void;
	onSignedIn: () => Promise<void>;
}) {
	const { frame, renderHeader } = useContext(AuthFormFrameContext);
	const header = (
		<BarePageHeader
			subtitle="Your account asks for a second step."
			title="Confirm it is you"
		/>
	);
	return (
		<div className={frame} data-testid="sign-in-second-step">
			<div className="w-full max-w-md">
				{renderHeader ? (
					renderHeader(header)
				) : (
					<div className="mb-6">{header}</div>
				)}
				<TwoStepConfirmForm
					methods={METHODS}
					onAnswer={async (answer) => {
						await signInWith(answer);
						await onSignedIn();
					}}
				/>
				<div className="mt-6 text-center text-sm">
					<button
						className="text-primary underline-offset-4 hover:underline"
						onClick={onRestart}
						type="button"
					>
						Start again
					</button>
				</div>
			</div>
		</div>
	);
}
