/**
 * Every word of every mail, in one place per language, so a translation is
 * one new object of the same shape. Templates never hold copy of their own.
 *
 * Voice: plain short English, warm, a little night-owl. One idea a line, no
 * filler, no em dashes.
 */

export type Locale = "en";

export const DEFAULT_LOCALE: Locale = "en";

const VOWEL = /^[aeiou]/i;

const en = {
	layout: {
		tagline: "the social network for builders.",
		reply: "Questions or a bug? Reply to this mail.",
	},
	common: {
		pasteLink: "Button not working? Paste this into your browser:",
		linkLife: (minutes: number) =>
			minutes % 60 === 0
				? `The link works once and runs out in ${minutes / 60 === 1 ? "an hour" : `${minutes / 60} hours`}.`
				: `The link works once and runs out in ${minutes} minutes.`,
	},
	welcome: {
		subject: "Welcome to Update Night",
		preview: "Your seat is saved. Here are three good first moves.",
		heading: (name?: string) => (name ? `You're in, ${name}.` : "You're in."),
		intro:
			"Update Night is where builders show what they're making, see what others ship, and keep up with AI without the noise.",
		movesTitle: "Three good first moves",
		moves: [
			{
				path: "/",
				title: "Post what you're building",
				body: "Half done counts. Builders here like the messy middle.",
			},
			{
				path: "/stacks",
				title: "Share your stack",
				body: "List the tools you use. Others add them in one go.",
			},
			{
				path: "/news",
				title: "Catch up on tonight's news",
				body: "The launches and updates that matter, sorted every night.",
			},
		],
		button: "Open Update Night",
		reason: "You got this because you just made an Update Night account.",
	},
	magicLink: {
		subject: "Your Update Night sign-in link",
		preview: "One tap and you're in. No password to dig up.",
		heading: "Here's your way in",
		body: (email: string) =>
			`Tap the button to sign in as ${email}. No password needed.`,
		button: "Sign me in",
		ignore: "Didn't ask to sign in? Ignore this mail and nothing happens.",
		reason: "You got this because someone asked to sign in with this address.",
	},
	verify: {
		subject: "Did you create an Update Night account?",
		preview: "Someone made an account with this address. Was it you?",
		heading: "Was this you?",
		body: (email: string) =>
			`Someone just made an Update Night account with ${email}. Confirm it only if that was you.`,
		effect:
			"Confirming signs you in, removes the password the account was made with, and signs out every other device, so only you keep access.",
		button: "Yes, that was me",
		ignore:
			"Not you? Don't click. Ignore this mail and the account stays unconfirmed.",
		reason: "You got this because an account was made with this address.",
	},
	password: {
		subject: "Set your Update Night password",
		preview: "Pick a password for your account. Nothing changes until you do.",
		heading: "Pick a new password",
		body: (email: string) =>
			`Someone asked to set a password for ${email}. If that was you, choose one below. You can then sign in with this address and the password, and with GitHub if it's connected.`,
		effect: "Setting it signs out every device, so only you keep access.",
		button: "Choose a password",
		ignore: "Not you? Ignore this mail. Nothing changes.",
		reason: "You got this because a password was asked for on this address.",
	},
	founding: {
		subject: "You are a founding member of Update Night",
		preview: "You backed us early. Here's what that gets you, for good.",
		heading: (name?: string) =>
			name ? `Thank you, ${name}.` : "Thank you, founder.",
		intro:
			"You backed Update Night before most people had heard of it. That makes you a founding member, and it stays that way.",
		perksTitle: "What's yours, for life",
		perks: [
			"Pro limits, for life. No renewals, no price changes.",
			"The Founding badge on your account.",
		],
		outro: "Tell us what you'd like us to build next. Just reply to this mail.",
		button: "Open your account",
		reason: "You got this because you bought Founding Lifetime.",
	},
	digest: {
		subject: "Update Night digest",
		preview: (count: number) =>
			count === 1
				? "One new pick worth a look."
				: `${count} new picks worth a look.`,
		heading: "Tonight's picks",
		intro: (name?: string) =>
			`${name ? `Hey ${name}, here's` : "Here's"} what landed since we last wrote. The good ones only.`,
		kind: {
			tool: "Tool",
			skill: "Skill",
			mcp: "MCP server",
			"component-library": "Component library",
			component: "Component",
		} as Record<string, string>,
		button: "See everything new",
		reason: "You got this because you get the Update Night digest.",
	},
	invitation: {
		subject: (inviter: string, org: string) =>
			`${inviter} invited you to ${org} on Update Night`,
		preview: (inviter: string, org: string) =>
			`${inviter} wants you in ${org}.`,
		heading: (org: string) => `Join ${org}`,
		body: (inviter: string, org: string, role: string) =>
			`${inviter} invited you to ${org} on Update Night, as ${VOWEL.test(role) ? "an" : "a"} ${role}.`,
		signIn:
			"Sign in with this address to accept. The invite is only for you, and it runs out in 7 days.",
		button: "Accept the invite",
		ignore: "Not expecting this? Ignore it and nothing happens.",
		reason: "You got this because someone invited this address.",
	},
};

export type Messages = typeof en;

const MESSAGES: Record<Locale, Messages> = { en };

/** The copy of one language; English when the language has none. */
export function copyFor(locale: Locale = DEFAULT_LOCALE): Messages {
	return MESSAGES[locale] ?? en;
}
