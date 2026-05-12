import { render } from "@react-email/components";
import type { Entry, User } from "@updatenight/types";
import { resend } from "./client.ts";
import { DigestEmail } from "./templates/digest.tsx";
import { FoundingThankYouEmail } from "./templates/founding-thank-you.tsx";
import { MagicLinkEmail } from "./templates/magic-link.tsx";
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
