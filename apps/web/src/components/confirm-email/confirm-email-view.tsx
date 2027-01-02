import { Button, buttonVariants } from "@updatenight/ui/components/button";
import Link from "next/link";
import type { ReactNode } from "react";
import {
	NOTICE_LINK,
	NewsletterNotice as Notice,
} from "@/src/components/newsletter/newsletter-notice";
import { VerifyEmailLine } from "@/src/components/verify-email";
import type { ConfirmOutcome } from "@/src/lib/confirm-email";
import { VERIFIED_PAGE } from "@/src/lib/verification-link";

/** What the page shows; it holds no token and asks the server nothing. */
export type ConfirmEmailStep =
	| ConfirmOutcome
	| "confirming"
	| "loading"
	/** The page was opened without a link. */
	| "no-link"
	/** The link is about the account that is signed in here. */
	| "ready"
	/** It is about another account, or nobody is signed in. */
	| "signed-out";

interface ViewProps {
	/** The address the link is about. */
	email: string;
	/** Where the page goes on to. */
	next: string;
	onConfirm: () => void;
	signedInAs?: string;
	step: ConfirmEmailStep;
}

const TITLE = "Confirm your email";
const DONE = "Your email is confirmed";

function GoOn({ children, href }: { children: ReactNode; href: string }) {
	// A whole new page, so that it knows who is signed in now.
	return (
		<a className={buttonVariants({ className: "w-full" })} href={href}>
			{children}
		</a>
	);
}

/**
 * The two ways for somebody who is not signed in to the account here. Signing
 * in comes first, because the other way removes the password: whoever made
 * the account may not be the one who reads the mail
 * (packages/auth/src/verified-address.ts).
 */
function SignedOut({ email, onConfirm, signedInAs }: ViewProps) {
	return (
		<Notice
			text={
				<>
					Someone made an Update Night account with {email}. Confirm it only if
					that was you.
					{signedInAs ? ` You are signed in here as ${signedInAs}.` : null}
				</>
			}
			title={TITLE}
		>
			<div className="space-y-5">
				<div className="space-y-2">
					<Link
						className={buttonVariants({ className: "w-full" })}
						href="/login"
					>
						Sign in first
					</Link>
					<p className="text-muted-foreground text-sm">
						Your password stays as it is.
					</p>
				</div>
				<div className="space-y-2">
					<Button
						className="w-full"
						onClick={onConfirm}
						type="button"
						variant="outline"
					>
						Confirm without signing in
					</Button>
					<p className="text-muted-foreground text-sm">
						This removes the password and the two-step sign-in, and signs out
						every device. You can set a new password after.
					</p>
				</div>
			</div>
		</Notice>
	);
}

export function ConfirmEmailView(props: ViewProps) {
	const { email, next, onConfirm, step } = props;
	switch (step) {
		case "no-link":
			return (
				<Notice
					text="The link in the email we sent you has what this page needs."
					title="Open this page from your email"
				>
					<Link className={NOTICE_LINK} href={VERIFIED_PAGE}>
						Get a new email on your account page
					</Link>
				</Notice>
			);
		case "loading":
			return <Notice text="One moment." title={TITLE} />;
		case "signed-out":
			return <SignedOut {...props} />;
		case "ready":
			return (
				<Notice
					text={`Is ${email} your address? Your password stays as it is.`}
					title={TITLE}
				>
					<Button className="w-full" onClick={onConfirm} type="button">
						Confirm my email
					</Button>
				</Notice>
			);
		case "confirming":
			return <Notice text="One moment." title="Confirming" />;
		case "kept":
			return (
				<Notice text={`Thank you. ${email} is confirmed.`} title={DONE}>
					<GoOn href={next}>Continue</GoOn>
				</Notice>
			);
		case "cleared":
			return (
				<Notice
					text={`${email} is confirmed, and you are signed in. The old password no longer works. You can set a new one on your account page.`}
					title={DONE}
				>
					<div className="space-y-4">
						<GoOn href={next}>Continue</GoOn>
						{next === VERIFIED_PAGE ? null : (
							<p className="text-sm">
								<a className={NOTICE_LINK} href={VERIFIED_PAGE}>
									Set a new password
								</a>
							</p>
						)}
					</div>
				</Notice>
			);
		case "before":
			return (
				<Notice
					text={`${email} was confirmed before, so there is nothing more to do.`}
					title={DONE}
				>
					<Link
						className={buttonVariants({ className: "w-full" })}
						href={`/login?redirect=${encodeURIComponent(next)}`}
					>
						Sign in
					</Link>
				</Notice>
			);
		case "expired":
			return (
				<Notice
					text="The link works for one hour. Ask for a new email here."
					title="This link has expired"
				>
					<VerifyEmailLine className="mt-0" email={email} returnPath={next} />
				</Notice>
			);
		case "broken":
			return (
				<Notice
					text="Open the link from the newest email again, or copy the whole address into the browser."
					title="This link does not work"
				>
					<Link className={NOTICE_LINK} href={VERIFIED_PAGE}>
						Get a new email on your account page
					</Link>
				</Notice>
			);
		default:
			return (
				<Notice
					text={`${email} is not confirmed yet. Try again in a moment.`}
					title="That did not work"
				>
					<Button className="w-full" onClick={onConfirm} type="button">
						Try again
					</Button>
				</Notice>
			);
	}
}
