import { Button } from "@updatenight/ui/components/button";
import Link from "next/link";
import { useState } from "react";
import { WAY_BACK_AFTER_NO } from "./leave-messages";
import { LinkNeeded } from "./link-needed";
import { NewsletterNotice, NOTICE_LINK } from "./newsletter-notice";
import { SubscribeField } from "./subscribe-field";
import { DEAD_LINK_AFTER, type SignupStep } from "./subscribe-messages";

/**
 * What the confirm page shows for each step. It holds no token and calls
 * nothing: the form (confirm-form.tsx) owns the token and the one post, and
 * hands the step here.
 */
export type ConfirmState =
	/** The page was opened without a token: a reload, the back button, or a bare address. */
	| { step: "no-link" }
	/** The post waits until a person looks at the page. */
	| { step: "waiting" }
	| { step: "confirming" }
	/** `email` is the masked address the server answered. */
	| { email: string; step: "done" }
	| { step: "invalid" }
	| { step: "expired" }
	| { step: "unavailable" }
	| { step: "error" };

function ConfirmButton({
	label = "Confirm",
	onConfirm,
}: {
	label?: string;
	onConfirm: () => void;
}) {
	return (
		<Button className="w-full" onClick={onConfirm} type="button">
			{label}
		</Button>
	);
}

/**
 * The card of a link that no longer works: a new signup, and under it the
 * way back for the one reader the field does nothing for: an address that
 * said no gets "not valid" or "expired" here as well (leave-messages.ts).
 * Once the reader used the field, the title and text say so (DEAD_LINK_AFTER)
 * in place of what was wrong with the link.
 * In the dark the field's own color is the card's, so it takes another one.
 */
function DeadLinkNotice({ text, title }: { text: string; title: string }) {
	const [step, setStep] = useState<SignupStep | null>(null);
	const words = step ? DEAD_LINK_AFTER[step] : { text, title };
	return (
		<NewsletterNotice text={words.text} title={words.title}>
			<div className="space-y-4">
				<SubscribeField
					className="mt-0 max-w-none"
					fieldClassName="dark:bg-muted"
					onStep={setStep}
					source="confirm-page"
				/>
				<p className="text-muted-foreground text-sm">{WAY_BACK_AFTER_NO}</p>
			</div>
		</NewsletterNotice>
	);
}

export function ConfirmView({
	onConfirm,
	state,
}: {
	onConfirm: () => void;
	state: ConfirmState;
}) {
	switch (state.step) {
		case "no-link":
			return (
				<LinkNeeded next="If you already confirmed, you are subscribed and there is nothing more to do. If not, open the confirmation link in the email again.">
					<p className="text-muted-foreground text-sm">
						No email?{" "}
						<Link className={NOTICE_LINK} href="/newsletter">
							Ask for a new one on the newsletter page
						</Link>
						.
					</p>
				</LinkNeeded>
			);
		case "waiting":
			return (
				<NewsletterNotice
					text="Confirm the address to start getting the Update Night digest."
					title="Confirm your subscription"
				>
					<ConfirmButton onConfirm={onConfirm} />
				</NewsletterNotice>
			);
		case "confirming":
			return <NewsletterNotice text="One moment." title="Confirming" />;
		case "done":
			return (
				<NewsletterNotice
					text={`The weekly digest goes to ${state.email || "your address"} every Saturday. Every email has a link to change what you get or to unsubscribe.`}
					title="You are subscribed"
				>
					<Link className={NOTICE_LINK} href="/newsletter">
						Read past issues
					</Link>
				</NewsletterNotice>
			);
		case "expired":
			return (
				<DeadLinkNotice
					text="Confirmation links work for a limited time. Enter your address again to ask for a new one."
					title="This confirmation link has expired"
				/>
			);
		case "invalid":
			return (
				<DeadLinkNotice
					text="Open the link from the email again, or copy the whole address into the browser. You can also ask for a new email."
					title="This confirmation link is not valid"
				/>
			);
		case "unavailable":
			return (
				<NewsletterNotice
					text="Please try again in a few minutes. The link in the email keeps working until it expires."
					title="Confirming is not available right now"
				>
					<ConfirmButton label="Try again" onConfirm={onConfirm} />
				</NewsletterNotice>
			);
		default:
			return (
				<NewsletterNotice
					text="Your address is not confirmed yet. Please try again."
					title="That did not work"
				>
					<ConfirmButton label="Try again" onConfirm={onConfirm} />
				</NewsletterNotice>
			);
	}
}
