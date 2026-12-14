"use client";

import { cn } from "@updatenight/ui/lib/utils";
import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import {
	type NewsletterFailure,
	type SubscribeSource,
	subscribe,
} from "@/src/lib/newsletter";
import { ConsentLine } from "../legal/consent-line";
import {
	SUBSCRIBE_DONE,
	SUBSCRIBE_RETRY,
	subscribeFailureText,
} from "./subscribe-messages";

type FieldState =
	| { step: "idle" }
	| { step: "sending" }
	| { step: "done" }
	| { reason: NewsletterFailure; step: "failed" };

/**
 * The newsletter signup: an address field and a button in one pill. The
 * list is double opt-in, so a signup ends with "check your inbox", never
 * with "you're in", and with a way back to the field for a reader who got
 * no email. `source` names the form for the signup counts.
 * `className` places the field and its messages; `fieldClassName` changes
 * only the pill (its color on a tinted panel), so the "check your inbox"
 * line never gets the pill's background.
 */
export function SubscribeField({
	className,
	fieldClassName,
	source,
}: {
	className?: string;
	fieldClassName?: string;
	source: SubscribeSource;
}) {
	const inputId = useId();
	const [state, setState] = useState<FieldState>({ step: "idle" });
	// The address of the last signup, so "Try again" brings the field back
	// filled in and with the cursor in it.
	const [lastEmail, setLastEmail] = useState("");
	const input = useRef<HTMLInputElement>(null);
	const focusField = useRef(false);

	useEffect(() => {
		if (state.step === "idle" && focusField.current) {
			focusField.current = false;
			input.current?.focus();
		}
	}, [state.step]);

	async function onSubmit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const email = new FormData(event.currentTarget).get("email");
		if (typeof email !== "string" || !email.trim()) {
			return;
		}
		setLastEmail(email.trim());
		setState({ step: "sending" });
		const result = await subscribe(email.trim(), source);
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
				<p className="mt-1.5 text-[13.5px] text-foreground/55">
					{SUBSCRIBE_RETRY.before}{" "}
					<button
						className="font-medium text-foreground/80 underline underline-offset-2 hover:no-underline"
						onClick={onTryAgain}
						type="button"
					>
						{SUBSCRIBE_RETRY.action}
					</button>{" "}
					{SUBSCRIBE_RETRY.after}
				</p>
			</div>
		);
	}

	return (
		<>
			<form
				className={cn(
					"mx-auto mt-7 flex h-12 w-full max-w-md items-center rounded-full bg-frame pr-1.5 pl-5",
					className,
					fieldClassName
				)}
				onSubmit={onSubmit}
			>
				<label className="sr-only" htmlFor={inputId}>
					Email
				</label>
				<input
					aria-describedby={
						state.step === "failed" ? `${inputId}-error` : undefined
					}
					aria-invalid={
						state.step === "failed" && state.reason === "invalid"
							? true
							: undefined
					}
					autoComplete="email"
					className="h-full min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-foreground/40"
					defaultValue={lastEmail}
					id={inputId}
					name="email"
					placeholder="name@email.com"
					ref={input}
					required
					type="email"
				/>
				<button
					className="h-9 shrink-0 rounded-full bg-foreground px-4 font-medium text-[14px] text-background transition-opacity hover:opacity-85 disabled:opacity-60"
					disabled={state.step === "sending"}
					type="submit"
				>
					{state.step === "sending" ? "Joining" : "Get the digest"}
				</button>
			</form>
			<ConsentLine action="joining" className="mt-2.5" />
			{state.step === "failed" && (
				<p
					className="mt-2 text-destructive text-sm"
					id={`${inputId}-error`}
					role="alert"
				>
					{subscribeFailureText(state.reason)}
				</p>
			)}
		</>
	);
}
