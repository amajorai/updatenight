"use client";

import { Button } from "@updatenight/ui/components/button";
import { Input } from "@updatenight/ui/components/input";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { authClient } from "@/src/lib/auth-client";
import { requireConnection } from "@/src/lib/offline/use-online";

/**
 * The error better-auth (1.6.11 and later) sends back to the login or signup
 * page when a GitHub or Google sign-in finds an account with the same address
 * that was made with a password and never verified. It is not linked until
 * the address is verified.
 */
export const ACCOUNT_NOT_LINKED = "account_not_linked";

type SendResult = { error?: { message?: string } | null } | undefined;

/** On the login and signup pages after that error: explains it and sends the verification email. */
export function VerifyEmailNotice({ returnPath }: { returnPath: string }) {
	const error = useSearchParams().get("error");
	if (error !== ACCOUNT_NOT_LINKED) {
		return null;
	}
	return (
		<VerifyEmailPanel
			send={(email) =>
				authClient.sendVerificationEmail({
					callbackURL: `${window.location.origin}${returnPath}`,
					email,
				})
			}
		/>
	);
}

export function VerifyEmailPanel({
	send,
}: {
	send: (email: string) => Promise<SendResult>;
}) {
	const [email, setEmail] = useState("");
	const [state, setState] = useState<"idle" | "sending" | "sent" | "failed">(
		"idle"
	);

	async function handleSubmit(event: React.FormEvent) {
		event.preventDefault();
		if (!requireConnection()) {
			return;
		}
		setState("sending");
		try {
			const result = await send(email.trim());
			setState(result?.error ? "failed" : "sent");
		} catch {
			setState("failed");
		}
	}

	return (
		<div
			className="mb-3 space-y-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-amber-800 text-xs dark:text-amber-200"
			data-testid="verify-email-notice"
			role="alert"
		>
			<p>
				An account with this address already exists and its address is not
				verified yet. Verify the address first, then continue with GitHub again.
			</p>
			<form className="flex gap-2" onSubmit={handleSubmit}>
				<Input
					aria-label="Email"
					autoComplete="email"
					onChange={(event) => setEmail(event.target.value)}
					placeholder="Email"
					required
					type="email"
					value={email}
				/>
				<Button
					disabled={state === "sending" || !email.trim()}
					type="submit"
					variant="outline"
				>
					{state === "sending" ? "Sending..." : "Send verification email"}
				</Button>
			</form>
			{state === "sent" ? (
				<p>
					If an account is waiting for verification at that address, an email is
					on its way. Open the link in it, then continue with GitHub.
				</p>
			) : null}
			{state === "failed" ? (
				<p className="text-red-500">
					The email could not be sent. Try again in a moment.
				</p>
			) : null}
		</div>
	);
}
