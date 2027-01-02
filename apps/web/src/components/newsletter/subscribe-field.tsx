"use client";

import { cn } from "@updatenight/ui/lib/utils";
import Link from "next/link";
import {
	type FormEvent,
	type ReactNode,
	useEffect,
	useId,
	useRef,
	useState,
} from "react";
import { myNewsletter } from "@/src/lib/live-state";
import {
	type MyNewsletter,
	type NewsletterResult,
	type SubscribeSource,
	saveMyNewsletter,
	subscribe,
} from "@/src/lib/newsletter";
import { VerifyEmailLine } from "../verify-email";
import { saveFailureText } from "./cadence-messages";
import {
	accountChoice,
	MANAGE_HREF,
	type MemberDigestView,
	memberDigestView,
	signupRoute,
	subscribedText,
} from "./member-signup";
import {
	MEMBER_JOINED,
	type SignupStep,
	SUBSCRIBE_DONE,
	SUBSCRIBE_RETRY,
} from "./subscribe-messages";
import {
	type FieldState,
	NOTE,
	SMALL_LINK,
	SubscribeNote,
} from "./subscribe-note";
import { subscriptionNote } from "./subscription-status";
import { loadMyNewsletter, useMemberDigest } from "./use-member-digest";

const PILL =
	"flex h-12 w-full items-center rounded-full bg-frame pr-1.5 pl-5 text-left";
const PILL_BUTTON =
	"flex h-9 shrink-0 items-center rounded-full bg-foreground px-4 font-medium text-[14px] text-background transition-opacity hover:opacity-85 disabled:opacity-60";

/**
 * The field and everything under it share this box, so they all start and
 * end at the same two edges.
 */
function FieldBox({
	children,
	className,
	role,
}: {
	children: ReactNode;
	className?: string;
	role?: "status";
}) {
	return (
		<div
			className={cn(
				"mx-auto mt-7 w-full max-w-md text-[15px] text-foreground/70",
				className
			)}
			role={role}
		>
			{children}
		</div>
	);
}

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
 * Under the field stands one note (subscribe-note.tsx); `hint` is a line
 * before the terms in it. `onStep` tells the parent when the reader asked for
 * the email or joined, and null when the field is back.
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
			<FieldBox className={className} role="status">
				<p className="text-pretty">{SUBSCRIBE_DONE}</p>
				<p className={NOTE}>
					{SUBSCRIBE_RETRY.before}{" "}
					<button className={SMALL_LINK} onClick={onTryAgain} type="button">
						{SUBSCRIBE_RETRY.action}
					</button>{" "}
					{SUBSCRIBE_RETRY.after}
				</p>
			</FieldBox>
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
			<FieldBox className={className} role="status">
				<p className="text-pretty">{note}</p>
				{view.kind === "pending" && account ? (
					<VerifyEmailLine className={NOTE} email={account.email} />
				) : (
					<p className={NOTE}>
						<Link className={SMALL_LINK} href={MANAGE_HREF}>
							Email settings
						</Link>
					</p>
				)}
			</FieldBox>
		);
	}

	return (
		<FieldBox className={className}>
			<form
				className={cn(PILL, fieldClassName)}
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
					className="mr-3 h-full min-w-0 flex-1 text-ellipsis bg-transparent text-[15px] text-foreground outline-none placeholder:text-foreground/60"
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
			<SubscribeNote
				account={account}
				hint={hint}
				inputId={inputId}
				state={state}
				value={value}
			/>
		</FieldBox>
	);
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
		<FieldBox className={className}>
			<div className={cn(PILL, "gap-3", fieldClassName)}>
				<p className="min-w-0 flex-1 text-[14px] text-foreground/80 leading-tight">
					{subscribedText(view)}
				</p>
				<Link className={PILL_BUTTON} href={MANAGE_HREF}>
					Manage
				</Link>
			</div>
			<p className={NOTE}>
				{joined && !failure && <span role="status">{MEMBER_JOINED} </span>}
				{failure && (
					<span className="text-destructive" role="alert">
						{failure}{" "}
					</span>
				)}
				<button
					className={SMALL_LINK}
					disabled={leaving}
					onClick={onUnsubscribe}
					type="button"
				>
					{leaving ? "Unsubscribing" : "Unsubscribe"}
				</button>
			</p>
		</FieldBox>
	);
}
