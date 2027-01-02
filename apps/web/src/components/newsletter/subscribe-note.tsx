import { cn } from "@updatenight/ui/lib/utils";
import type { NewsletterFailure } from "@/src/lib/newsletter";
import { ConsentLine } from "../legal/consent-line";
import { VerifyEmailLine } from "../verify-email";
import { type SignedInAccount, signupRoute } from "./member-signup";
import {
	MEMBER_HINT,
	MEMBER_LEFT,
	SETTINGS_UNREAD,
	subscribeFailureText,
} from "./subscribe-messages";

export type FieldState =
	| { step: "idle" }
	| { step: "sending" }
	/** The confirmation email was asked for: "check your inbox". */
	| { step: "done" }
	/** A member's own verified address joined in one click. */
	| { step: "joined" }
	/** A member unsubscribed from here. */
	| { step: "left" }
	/** A member's settings could not be read, so nothing was asked for. */
	| { step: "unread" }
	| { reason: NewsletterFailure; step: "failed" };

/** The small line under the field; the terms fit on one row of a phone. */
export const NOTE =
	"mt-2.5 text-pretty text-[12px] text-foreground/60 leading-snug";
export const SMALL_LINK =
	"font-medium text-foreground/80 underline underline-offset-2 hover:no-underline disabled:opacity-60";

/**
 * The one note under the field, never two at once: what went wrong, else that
 * the member left, else that the address in the field is the account's own
 * and not verified (so one click cannot sign it up), else the terms. Typing
 * in the field brings the terms back after the first two.
 */
export function SubscribeNote({
	account,
	hint,
	inputId,
	state,
	value,
}: {
	account: SignedInAccount | null;
	hint?: string;
	inputId: string;
	state: FieldState;
	/** The address in the field. */
	value: string;
}) {
	if (state.step === "failed" || state.step === "unread") {
		return (
			<p
				className={cn(NOTE, "text-destructive")}
				id={`${inputId}-error`}
				role="alert"
			>
				{state.step === "failed" ? (
					subscribeFailureText(state.reason)
				) : (
					<>
						{SETTINGS_UNREAD}{" "}
						<button
							className="font-medium underline underline-offset-2 hover:no-underline"
							form={`${inputId}-form`}
							type="submit"
						>
							Try again
						</button>
					</>
				)}
			</p>
		);
	}
	if (state.step === "left") {
		return (
			<p className={NOTE} role="status">
				{MEMBER_LEFT}
			</p>
		);
	}
	const own = account !== null && signupRoute(value, account) === "account";
	if (own && !account.verified) {
		return <VerifyEmailLine className={NOTE} email={account.email} />;
	}
	return (
		<>
			{hint && <p className={NOTE}>{own ? MEMBER_HINT : hint}</p>}
			<ConsentLine
				action="joining"
				className={cn(NOTE, hint && "mt-1")}
				short
			/>
		</>
	);
}
