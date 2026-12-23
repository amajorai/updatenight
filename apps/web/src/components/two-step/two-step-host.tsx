"use client";

import {
	TWO_STEP_CONFIRM,
	TWO_STEP_SETUP,
	type TwoStepRefusal,
} from "@updatenight/config/two-step";
import { buttonVariants } from "@updatenight/ui/components/button";
import {
	Credenza,
	CredenzaContent,
	CredenzaDescription,
	CredenzaHeader,
	CredenzaTitle,
} from "@updatenight/ui/components/credenza";
import Link from "next/link";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { sendConfirm } from "@/src/lib/two-step/api";
import {
	currentAsk,
	subscribeAsk,
	type TwoStepAsk,
} from "@/src/lib/two-step/confirm";
import { SignInAgainButton } from "./sign-in-again-button";
import { TwoStepConfirmForm } from "./two-step-confirm-form";
import { TWO_STEP_HREF, twoStepHref } from "./two-step-paths";

function wordsOf({ action, code }: TwoStepRefusal): {
	description: string;
	title: string;
} {
	if (code === TWO_STEP_CONFIRM) {
		return {
			description: action
				? "This change asks every time."
				: "You are not asked again for 30 minutes.",
			title: "Confirm it is you",
		};
	}
	if (code === TWO_STEP_SETUP) {
		return {
			description:
				"The admin pages need a second step at sign-in: an authenticator app or a passkey.",
			title: "Set up two-step sign-in",
		};
	}
	return {
		description:
			"Your first sign-in method can only be added within 30 minutes of signing in.",
		title: "Sign in again",
	};
}

function AskBody({ ask }: { ask: TwoStepAsk }) {
	const { action, code, methods } = ask.refusal;
	if (code === TWO_STEP_CONFIRM) {
		return (
			<TwoStepConfirmForm
				key={ask.id}
				methods={methods}
				onAnswer={async (answer) => {
					await sendConfirm(answer, action);
					ask.settle(true);
				}}
			/>
		);
	}
	const className = buttonVariants({ className: "w-full", size: "lg" });
	return code === TWO_STEP_SETUP ? (
		<Link
			className={className}
			// Back to this page afterwards. The dialog only opens in a browser.
			href={twoStepHref(window.location.pathname + window.location.search)}
		>
			Set it up
		</Link>
	) : (
		<SignInAgainButton className={className} returnPath={TWO_STEP_HREF} />
	);
}

/**
 * The one "Confirm it is you" dialog of the admin and account pages, a drawer
 * on phones. It opens when the API refuses an action that went through
 * `confirmed` or `guardActions` (lib/two-step/confirm.ts); a right answer
 * runs the action again, closing it leaves everything as it was.
 */
export function TwoStepHost() {
	const ask = useSyncExternalStore(subscribeAsk, currentAsk, () => null);
	// The words stay up while it closes, so it does not empty as it leaves.
	const last = useRef<TwoStepAsk | null>(null);
	if (ask) {
		last.current = ask;
	}
	const shown = ask ?? last.current;

	// Nobody can answer once the page is gone.
	useEffect(() => () => currentAsk()?.settle(false), []);

	const words = shown && wordsOf(shown.refusal);
	return (
		<Credenza
			onOpenChange={(open) => {
				if (!open) {
					ask?.settle(false);
				}
			}}
			open={ask !== null}
		>
			<CredenzaContent className="sm:max-w-sm" data-testid="two-step-confirm">
				<CredenzaHeader>
					<CredenzaTitle>{words?.title}</CredenzaTitle>
					<CredenzaDescription>{words?.description}</CredenzaDescription>
				</CredenzaHeader>
				{shown && <AskBody ask={shown} />}
			</CredenzaContent>
		</Credenza>
	);
}
