import { render } from "@react-email/components";
import type { Entry, User } from "@updatenight/types";
import { resend } from "./client.ts";
import { DigestEmail } from "./templates/digest.tsx";
import { FoundingThankYouEmail } from "./templates/founding-thank-you.tsx";
import { MagicLinkEmail } from "./templates/magic-link.tsx";
import { PasswordLinkEmail } from "./templates/password-link.tsx";
import { VerifyAccountEmail } from "./templates/verify-account.tsx";
import { WelcomeEmail } from "./templates/welcome.tsx";

const FROM = "Update Night <hello@updatenight.com>";

export async function sendWelcome(
	user: Pick<User, "email" | "name">
): Promise<void> {
	const html = await render(<WelcomeEmail name={user.name} />);
	await resend.emails.send({
		from: FROM,
		to: user.email,
		subject: "Welcome to Update Night",
		html,
	});
}

export async function sendMagicLink(
	user: Pick<User, "email">,
	url: string
): Promise<void> {
	const html = await render(<MagicLinkEmail email={user.email} url={url} />);
	await resend.emails.send({
		from: FROM,
		to: user.email,
		subject: "Your Update Night sign-in link",
		html,
	});
}

// The mail of POST /api/auth/send-verification-email. Anybody can ask for it
// for any unconfirmed account, so it says that an account was created and
// asks the reader to click only if that was them.
export async function sendAccountVerification(
	user: Pick<User, "email">,
	url: string
): Promise<void> {
	const html = await render(
		<VerifyAccountEmail email={user.email} url={url} />
	);
	await resend.emails.send({
		from: FROM,
		to: user.email,
		subject: "Did you create an Update Night account?",
		html,
	});
}

// The link of "Forgot password" and of "Set a password". Anybody can ask for
// it for any address, so it says that a password was asked for and that
// nothing changes unless the reader opens it.
export async function sendPasswordLink(
	user: Pick<User, "email">,
	url: string
): Promise<void> {
	const html = await render(<PasswordLinkEmail email={user.email} url={url} />);
	await resend.emails.send({
		from: FROM,
		to: user.email,
		subject: "Set your Update Night password",
		html,
	});
}

export async function sendDigest(
	user: Pick<User, "email" | "name">,
	items: Pick<Entry, "name" | "tagline" | "kind" | "slug" | "homepageUrl">[]
): Promise<void> {
	const html = await render(<DigestEmail items={items} user={user} />);
	await resend.emails.send({
		from: FROM,
		to: user.email,
		subject: "Update Night digest",
		html,
	});
}

export async function sendFoundingThankYou(
	user: Pick<User, "email" | "name">
): Promise<void> {
	const html = await render(<FoundingThankYouEmail name={user.name} />);
	await resend.emails.send({
		from: FROM,
		to: user.email,
		subject: "You are a founding member of Update Night",
		html,
	});
}
