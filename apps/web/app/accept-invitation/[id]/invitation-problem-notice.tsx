"use client";

import { Button } from "@updatenight/ui/components/button";
import Link from "next/link";
import { useState } from "react";
import {
	NewsletterNotice,
	NOTICE_LINK,
} from "@/src/components/newsletter/newsletter-notice";
import { VerifyEmailLine } from "@/src/components/verify-email";
import {
	INVITATION_PROBLEMS,
	type InvitationProblem,
} from "@/src/lib/invitation-problem";
import { signInAgain } from "@/src/lib/two-step/sign-in-again";

/** Why the member cannot join, and the way on when there is one. */
export function InvitationProblemNotice({
	email,
	path,
	problem,
}: {
	/** The address of the signed-in account. */
	email: string;
	/** The address of the invitation, to come back to. */
	path: string;
	problem: InvitationProblem;
}) {
	const { text, title } = INVITATION_PROBLEMS[problem];
	return (
		<NewsletterNotice text={text} title={title}>
			<div className="space-y-3">
				{problem === "unverified" && (
					<div className="text-[13.5px] text-foreground/60">
						<VerifyEmailLine className="mt-0" email={email} returnPath={path} />
						<p className="mt-2">
							The link leads back to this invitation. Opening it removes the
							password and the two-step sign-in set before, and signs out your
							other devices. You can set a new password on your account page.
						</p>
					</div>
				)}
				{problem === "other-account" && (
					<SwitchAccount email={email} path={path} />
				)}
				<Link className={`${NOTICE_LINK} text-sm`} href="/account">
					Open your account
				</Link>
			</div>
		</NewsletterNotice>
	);
}

/** Signs out and opens the sign-in page, which leads back to `path`. */
function SwitchAccount({ email, path }: { email: string; path: string }) {
	const [leaving, setLeaving] = useState(false);
	const [failed, setFailed] = useState(false);

	async function onSwitch() {
		setLeaving(true);
		setFailed(false);
		try {
			await signInAgain(path);
		} catch {
			setFailed(true);
			setLeaving(false);
		}
	}

	return (
		<div className="space-y-3">
			<p className="text-foreground/60 text-sm">
				You are signed in as {email}.
			</p>
			<Button
				className="w-full"
				disabled={leaving}
				onClick={onSwitch}
				type="button"
			>
				{leaving ? "Signing out" : "Use another account"}
			</Button>
			{failed && (
				<p className="text-destructive text-sm" role="alert">
					You are still signed in. Please try again.
				</p>
			)}
		</div>
	);
}
