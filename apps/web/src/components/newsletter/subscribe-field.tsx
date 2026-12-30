"use client";

import { cn } from "@updatenight/ui/lib/utils";
import Link from "next/link";
import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { myNewsletter } from "@/src/lib/live-state";
import {
	type MyNewsletter,
	type NewsletterFailure,
	type NewsletterResult,
	type SubscribeSource,
	saveMyNewsletter,
	subscribe,
} from "@/src/lib/newsletter";
import { ConsentLine } from "../legal/consent-line";
import { VerifyEmailLine } from "../verify-email";
import { saveFailureText } from "./cadence-messages";
import {
	accountChoice,
	MANAGE_HREF,
	type MemberDigestView,
	memberDigestView,
	type SignedInAccount,
	signupRoute,
	subscribedText,
} from "./member-signup";
import {
	MEMBER_HINT,
	MEMBER_JOINED,
	MEMBER_LEFT,
	SETTINGS_UNREAD,
	type SignupStep,
	SUBSCRIBE_DONE,
	SUBSCRIBE_RETRY,
	subscribeFailureText,
} from "./subscribe-messages";
import { subscriptionNote } from "./subscription-status";
import { loadMyNewsletter, useMemberDigest } from "./use-member-digest";

type FieldState =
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

const SMALL_LINK =
	"font-medium text-foreground/80 underline underline-offset-2 hover:no-underline disabled:opacity-60";
const PILL =
	"mx-auto mt-7 flex h-12 w-full max-w-md items-center rounded-full bg-frame pr-1.5 pl-5";
const PILL_BUTTON =
	"flex h-9 shrink-0 items-center rounded-full bg-foreground px-4 font-medium text-[14px] text-background transition-opacity hover:opacity-85 disabled:opacity-60";

function hasFailed(state: FieldState): boolean {
	return state.step === "failed" || state.step === "unread";
}

/** What a card around the field may say about it. */
function signupStep(step: FieldState["step"]): SignupStep | null {
	if (step === "done") {
		return "asked";
	}
	return step === "joined" ? "joined" : null;
}

/**
 * The newsletter signup: an address field and a button in one pill. For a
 * visitor the list is double opt-in, so a signup ends with "check your
 * inbox", never with "you're in", and with a way back to the field for a
 * reader who got no email.
 *
 * Signed in, the field starts with the account's address and stays
 * editable. The account's own verified address joins in one click with no
 * email to open; any other address gets the confirmation email
 * (member-signup.ts). A member who already gets the digest sees that, with
 * Manage and Unsubscribe, in the place of the field.
 *
 * `source` names the form for the signup counts. `className` places the
 * field and its messages; `fieldClassName` changes only the pill (its color
 * on a tinted panel), so the lines under it never get the pill's background.
 * `hint` is a line under the field for visitors; while a member's own
 * verified address is in the field, MEMBER_HINT takes its place. `onStep`
 * tells the parent when the reader asked for the email or joined, and null
 * when the field is back.
 */
export function SubscribeField({
	className,
	fieldClassName,
	hint,
	onStep,
	source,
}: {
	className?: string;
	fieldClassName?: string;
	hint?: string;
	onStep?: (step: SignupStep | null) => void;
	source: SubscribeSource;
}) {
	const inputId = useId();
	const member = useMemberDigest();
	const [state, setState] = useState<FieldState>({ step: "idle" });
	// What the reader typed; until they type, the field shows the account's
	// address (or nothing for a visitor).
	const [typed, setTyped] = useState<string | null>(null);
	const input = useRef<HTMLInputElement>(null);
	const focusField = useRef(false);

	useEffect(() => {
		if (state.step === "idle" && focusField.current) {
			focusField.current = false;
			input.current?.focus();
		}
	}, [state.step]);

	const shownStep = signupStep(state.step);
	useEffect(() => {
		onStep?.(shownStep);
	}, [onStep, shownStep]);

	const account = member.status === "signed-out" ? null : member.account;
	const value = typed ?? account?.email ?? "";
	// Every step of the signup offers the account's own verification email.
	const verifyLine = <UnverifiedAccountLine account={account} />;
	const view: MemberDigestView =
		member.status === "ready" && account
			? memberDigestView(member.me, account.verified)
			: { kind: "form" };

	/** The settings to decide with: the live copy, or one read now. */
	async function currentSettings(): Promise<NewsletterResult<MyNewsletter>> {
		if (member.status === "signed-out") {
			return { ok: false, reason: "signed-out" };
		}
		const live = myNewsletter.get("me");
		return live
			? { ok: true, data: live }
			: await loadMyNewsletter(member.userId);
	}

	/**
	 * The signup of the account's own address (one click when it is
	 * verified, else the server mails the confirmation email). True when it
	 * settled the signup, also when the settings could not be read: the
	 * public form mails no reader who is active already, so it would say
	 * "check your inbox" for an email that never goes out. False when the
	 * public form should ask instead: the server changed nothing (the address
	 * is on the list under another account).
	 */
	async function joinAsMember(): Promise<boolean> {
		const before = await currentSettings();
		if (!before.ok) {
			setState(
				before.reason === "signed-out"
					? { step: "failed", reason: before.reason }
					: { step: "unread" }
			);
			return true;
		}
		const result = await saveMyNewsletter(accountChoice(before.data));
		if (!result.ok) {
			setState({ step: "failed", reason: result.reason });
			return true;
		}
		const { confirmationSent, preferences } = result.data;
		if (preferences) {
			const saved = { dailyAvailable: preferences.dailyAvailable, preferences };
			myNewsletter.set("me", saved);
			if (memberDigestView(saved, true).kind === "subscribed") {
				setState({ step: "joined" });
				return true;
			}
		}
		if (confirmationSent) {
			setState({ step: "done" });
			return true;
		}
		return false;
	}

	async function onSubmit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const email = value.trim();
		if (!email) {
			return;
		}
		setTyped(email);
		setState({ step: "sending" });
		if (signupRoute(email, account) === "account" && (await joinAsMember())) {
			return;
		}
		const result = await subscribe(email, source);
		setState(
			result.ok ? { step: "done" } : { step: "failed", reason: result.reason }
		);
	}

	function onTryAgain() {
		focusField.current = true;
		setState({ step: "idle" });
	}

	if (state.step === "done") {
		return (
			<div
				className={cn("mt-7 text-[15px] text-foreground/70", className)}
				role="status"
			>
				<p>{SUBSCRIBE_DONE}</p>
				<p className="mt-1.5 text-[13.5px] text-foreground/60">
					{SUBSCRIBE_RETRY.before}{" "}
					<button className={SMALL_LINK} onClick={onTryAgain} type="button">
						{SUBSCRIBE_RETRY.action}
					</button>{" "}
					{SUBSCRIBE_RETRY.after}
				</p>
				{verifyLine}
			</div>
		);
	}

	if (view.kind === "subscribed") {
		return (
			<SubscribedPanel
				className={className}
				fieldClassName={fieldClassName}
				joined={state.step === "joined"}
				onLeft={() => setState({ step: "left" })}
				view={view}
			/>
		);
	}

	if (view.kind === "pending" || view.kind === "stopped") {
		const note =
			view.kind === "pending"
				? SUBSCRIBE_DONE
				: subscriptionNote({ status: view.status });
		return (
			<div
				className={cn("mt-7 text-[15px] text-foreground/70", className)}
				role="status"
			>
				<p>{note}</p>
				<p className="mt-1.5 text-[13.5px] text-foreground/60">
					<Link className={SMALL_LINK} href={MANAGE_HREF}>
						Email settings
					</Link>
				</p>
				{verifyLine}
			</div>
		);
	}

	const oneClick =
		account?.verified === true && signupRoute(value, account) === "account";
	const below = hint && oneClick ? MEMBER_HINT : hint;

	return (
		<>
			<form
				className={cn(PILL, className, fieldClassName)}
				id={`${inputId}-form`}
				onSubmit={onSubmit}
			>
				<label className="sr-only" htmlFor={inputId}>
					Email
				</label>
				<input
					aria-describedby={hasFailed(state) ? `${inputId}-error` : undefined}
					aria-invalid={
						state.step === "failed" && state.reason === "invalid"
							? true
							: undefined
					}
					autoComplete="email"
					className="h-full min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-foreground/60"
					id={inputId}
					name="email"
					onChange={(event) => {
						setTyped(event.target.value);
						if (hasFailed(state) || state.step === "left") {
							setState({ step: "idle" });
						}
					}}
					placeholder="name@email.com"
					ref={input}
					required
					type="email"
					value={value}
				/>
				<button
					className={PILL_BUTTON}
					disabled={state.step === "sending"}
					type="submit"
				>
					{state.step === "sending" ? "Joining" : "Get the digest"}
				</button>
			</form>
			<ConsentLine action="joining" className="mt-2.5" />
			{state.step === "left" && (
				<p className="mt-2 text-[13.5px] text-foreground/70" role="status">
					{MEMBER_LEFT}
				</p>
			)}
			<FailureLine inputId={inputId} state={state} />
			{below && <p className="mt-3 text-[13px] text-foreground/60">{below}</p>}
			{verifyLine}
		</>
	);
}

/** What went wrong, under the field; "Try again" sends the form once more. */
function FailureLine({
	inputId,
	state,
}: {
	inputId: string;
	state: FieldState;
}) {
	if (!(state.step === "failed" || state.step === "unread")) {
		return null;
	}
	return (
		<p
			className="mt-2 text-destructive text-sm"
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

/** "Resend verification email" for a member whose address is not verified. */
function UnverifiedAccountLine({
	account,
}: {
	account: SignedInAccount | null;
}) {
	return account && !account.verified ? (
		<VerifyEmailLine email={account.email} />
	) : null;
}

/**
 * A member who gets the digest: what they get, in the place of the field,
 * with Manage (the Email section of the account page) and Unsubscribe.
 */
function SubscribedPanel({
	className,
	fieldClassName,
	joined,
	onLeft,
	view,
}: {
	className?: string;
	fieldClassName?: string;
	joined: boolean;
	onLeft: () => void;
	view: { daily: boolean; forYou?: boolean; weekly: boolean };
}) {
	const [leaving, setLeaving] = useState(false);
	const [failure, setFailure] = useState<string | null>(null);

	async function onUnsubscribe() {
		setLeaving(true);
		setFailure(null);
		const result = await saveMyNewsletter({ weekly: false, daily: false });
		setLeaving(false);
		if (!result.ok) {
			setFailure(saveFailureText(result.reason));
			return;
		}
		const { preferences } = result.data;
		if (!preferences) {
			setFailure(saveFailureText("error"));
			return;
		}
		myNewsletter.set("me", {
			dailyAvailable: preferences.dailyAvailable,
			preferences,
		});
		onLeft();
	}

	return (
		<>
			<div className={cn(PILL, "gap-3", className, fieldClassName)}>
				<p className="min-w-0 flex-1 text-[14px] text-foreground/80 leading-tight">
					{subscribedText(view)}
				</p>
				<Link className={PILL_BUTTON} href={MANAGE_HREF}>
					Manage
				</Link>
			</div>
			{joined && (
				<p className="mt-2.5 text-[13.5px] text-foreground/70" role="status">
					{MEMBER_JOINED}
				</p>
			)}
			<p className="mt-2 text-[12.5px] text-foreground/60 leading-snug">
				<button
					className="underline underline-offset-2 hover:text-foreground hover:no-underline disabled:opacity-60"
					disabled={leaving}
					onClick={onUnsubscribe}
					type="button"
				>
					{leaving ? "Unsubscribing" : "Unsubscribe"}
				</button>
			</p>
			{failure && (
				<p className="mt-2 text-destructive text-sm" role="alert">
					{failure}
				</p>
			)}
		</>
	);
}
