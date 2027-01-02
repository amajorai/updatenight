"use client";

import { cn } from "@updatenight/ui/lib/utils";
import { useState } from "react";
import {
	PANEL,
	PANEL_ACTION,
	SECTION_TITLE,
} from "@/src/components/gallery/gallery-classes";
import {
	HIDDEN_CHECK_TIMEOUT_MS,
	useTurnstile,
} from "@/src/components/turnstile-widget";
import { requestVerificationLink } from "@/src/lib/verification-link";

type SendState =
	| { step: "idle" }
	| { step: "sending" }
	| { step: "sent" }
	| { step: "failed"; words: string };

/** What the link in the email does, as its page says it too. */
export const VERIFY_EFFECT =
	"Open the link where you are signed in, and your password stays. Confirming without signing in removes the password and the two-step sign-in set before, and signs out your devices.";

function useVerificationLink(email: string, returnPath?: string) {
	const [state, setState] = useState<SendState>({ step: "idle" });
	// Loads when the button is pressed, and is hidden unless Cloudflare needs
	// a click; nothing without a site key.
	const captcha = useTurnstile({ appearance: "interaction-only" });

	async function send() {
		setState({ step: "sending" });
		await captcha.finished(HIDDEN_CHECK_TIMEOUT_MS);
		const blocked = captcha.blocker();
		if (blocked) {
			setState({ step: "failed", words: blocked });
			return;
		}
		const failure = await requestVerificationLink(
			email,
			captcha.token(),
			returnPath
		);
		// A token works once: the next email needs a new check.
		captcha.reset();
		setState(failure ? { step: "failed", words: failure } : { step: "sent" });
	}

	return { send, state, widget: captcha.widget };
}

export function buttonWords(step: SendState["step"]): string {
	if (step === "sending") {
		return "Sending";
	}
	if (step === "failed") {
		return "Try again";
	}
	return step === "sent" ? "Send again" : "Resend verification email";
}

function Outcome({ email, state }: { email: string; state: SendState }) {
	if (state.step === "failed") {
		return (
			<p className="mt-2 text-destructive text-sm" role="alert">
				{state.words}
			</p>
		);
	}
	if (state.step === "sent") {
		return (
			<p className="mt-2 text-[13.5px] text-foreground/70" role="status">
				Sent to {email}. The link works for one hour.
			</p>
		);
	}
	return null;
}

/** The account page's panel for a member whose address is not verified yet. */
export function VerifyEmailPanel({ email }: { email: string }) {
	const { send, state, widget } = useVerificationLink(email);
	return (
		<section aria-labelledby="verify-email-title" className={PANEL}>
			<h2 className={`${SECTION_TITLE} mb-1`} id="verify-email-title">
				Verify your email
			</h2>
			<p className="mb-4 text-[14px] text-muted-foreground">
				{email} isn't verified yet. {VERIFY_EFFECT}
			</p>
			<button
				className={PANEL_ACTION}
				disabled={state.step === "sending"}
				onClick={send}
				type="button"
			>
				{buttonWords(state.step)}
			</button>
			<Outcome email={email} state={state} />
			{widget}
		</section>
	);
}

/** What the small line says before its button; the outcome takes its place. */
export function verifyLineWords(email: string, state: SendState): string {
	if (state.step === "failed") {
		return state.words;
	}
	return state.step === "sent"
		? `Sent to ${email}. The link works for one hour.`
		: "Your email isn't verified.";
}

/** The same button as one small line, such as under a digest signup field. */
export function VerifyEmailLine({
	className,
	email,
	returnPath,
}: {
	className?: string;
	email: string;
	/** Where the emailed link leads back to; the account page without it. */
	returnPath?: string;
}) {
	const { send, state, widget } = useVerificationLink(email, returnPath);
	return (
		<div className={cn("mt-2 text-[13.5px] text-foreground/60", className)}>
			<p>
				<span
					aria-live="polite"
					className={cn(
						"wrap-anywhere",
						state.step === "failed" && "text-destructive"
					)}
				>
					{verifyLineWords(email, state)}
				</span>{" "}
				<button
					className="font-medium text-foreground/80 underline underline-offset-2 hover:no-underline disabled:opacity-60"
					disabled={state.step === "sending"}
					onClick={send}
					title={VERIFY_EFFECT}
					type="button"
				>
					{buttonWords(state.step)}
				</button>
			</p>
			{widget}
		</div>
	);
}
