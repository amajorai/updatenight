"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { authClient } from "@/src/lib/auth-client";
import { authReturnPath } from "@/src/lib/auth-return-path";
import { confirmEmail, linkEmail, sameEmail } from "@/src/lib/confirm-email";
import { purgeUserData } from "@/src/lib/offline/messages";
import { VERIFIED_PAGE } from "@/src/lib/verification-link";
import { type ConfirmEmailStep, ConfirmEmailView } from "./confirm-email-view";

/**
 * Holds the token of the link and confirms when the button is pressed. What
 * each step shows is in confirm-email-view.tsx.
 *
 * The token stays in the address, unlike on the newsletter's pages: signing
 * in first, in the dialog over this page, comes back to this address. It
 * works for an hour, and once.
 */
export function ConfirmEmailForm() {
	const params = useSearchParams();
	const token = params.get("token") ?? "";
	const email = linkEmail(token);
	const asked = authReturnPath(params.get("next") ?? undefined);
	const { data: session, isPending } = authClient.useSession();
	const [pressed, setPressed] = useState<ConfirmEmailStep | null>(null);

	async function confirm() {
		if (!email) {
			return;
		}
		setPressed("confirming");
		const outcome = await confirmEmail(token, email);
		if (outcome === "cleared") {
			// What was kept for offline use belongs to the visitor before.
			await purgeUserData();
		}
		setPressed(outcome);
	}

	function step(): ConfirmEmailStep {
		if (pressed) {
			return pressed;
		}
		if (!token) {
			return "no-link";
		}
		if (!email) {
			return "broken";
		}
		if (isPending) {
			return "loading";
		}
		if (!sameEmail(session?.user.email, email)) {
			return "signed-out";
		}
		return session?.user.emailVerified ? "kept" : "ready";
	}

	return (
		<ConfirmEmailView
			email={email ?? ""}
			next={asked === "/" ? VERIFIED_PAGE : asked}
			onConfirm={confirm}
			signedInAs={session?.user.email}
			step={step()}
		/>
	);
}
