/**
 * GTM's email copy, word for word (outreach-1209 TEMPLATES.md and
 * REPLIES.md, 9 Dec). `{name}` is a fill-in; a line part starting with
 * `[if name]` runs to the end of its line and is dropped whole when that
 * fill-in is empty. Change copy only from GTM's files.
 */
import type { Segment } from "./types.ts";

export interface EmailTemplate {
	body: string;
	id: string;
	kind: "first" | "followup" | "reply";
	/** Empty for replies: they keep the thread's subject. */
	subject: string;
}

const INTRO =
	"I'm Jia Wei from Update Night, a directory and community where developers find tools and the people who build them.";
const CLOSE_ONCE =
	"If it's not for you, no problem, and I won't write again.";

/** The footer of every email, word for word. */
export const FOOTER_TEMPLATE = `Jia Wei, Update Night
A Major Pte. Ltd., 71 Ayer Rajah Cres., #02-18, Singapore 139951

You're getting this because {why_line}. Reply "no thanks" and I won't email again.`;

/** The why line per contact purpose (TEMPLATES.md footer). */
export const WHY_LINES = {
	contact: "{project}'s website lists this address for contact",
	press: "{project}'s website lists this address for press",
	partnerships: "{company}'s website lists this address for partnerships",
} as const;

export const FIRST_TEMPLATES: Record<Segment, EmailTemplate> = {
	P1: {
		id: "P1-first",
		kind: "first",
		subject: "{project} on Update Night",
		body: `Hi {greeting},

${INTRO} {project} already has a page there. [if views_30d] {views_30d} people opened it in the last 30 days.

We made the page from {project}'s public info, so some of it may be out of date. If you claim it, you can edit it and keep it current. Claiming is free: {listing_url}

{footer}`,
	},
	P2: {
		id: "P2-first",
		kind: "first",
		subject: "Adding {project} to Update Night?",
		body: `Hi {greeting},

${INTRO} I came across {project} on {found_via} and I'd like to list it in our {category} section.

Listing is free. If you reply "yes", I'll add it from your public info (name, a one-line description, logo and link), and you can claim the page afterwards to edit it. This is the section it would go in: {category_url}

{footer}`,
	},
	S: {
		id: "S-first",
		kind: "first",
		subject: "{project} and {advisory_id}",
		body: `Hi {greeting},

I'm Jia Wei from Update Night, a community for developers that also tracks security advisories for open source packages. {project}'s public {manifest_file} pins {package} {version}, which is affected by {advisory_id} ({severity}, fixed in {fixed_version}).

The details and the fixed version are on our page for it: {advisory_url}

[if alerts_live] The same page lets you follow your stack and hear about the next advisory that affects it.

{footer}`,
	},
	L: {
		id: "L-first",
		kind: "first",
		subject: "Launching {project} on Update Night",
		body: `Hi {greeting},

I'm Jia Wei from Update Night, a community where developers share what they build. Your site says {project} launches {launch_when}, so I wanted to mention our daily launch page. {free_launches_per_day} launches a day are free, first come first served, and you choose the date.

If it helps, you can book a day here: {launchpad_url}

{footer}`,
	},
	F: {
		id: "F-first",
		kind: "first",
		subject: "Builder perks for {company}",
		body: `Hi {greeting},

I'm Jia Wei from Update Night, a community where developers share what they build. We run Update Night Builders for people shipping real products, and members currently get {perk_summary}. [if includes_ryu] Ryu is made by our own company, A Major.

I'm writing because {company} {fit_phrase}. To join, add {company} as a project on Update Night, then apply here: {builders_url}

{footer}`,
	},
	J: {
		id: "J-first",
		kind: "first",
		subject: "Your {role_title} opening on Update Night",
		body: `Hi {greeting},

I'm Jia Wei from Update Night, a community where developers share their projects and the tools they use. I saw on your careers page that {company} is hiring a {role_title}. Update Night has a job board where developers apply with their profile, projects and stack, and they can filter jobs by the tools they use.

A post costs {job_price} for 30 days: {post_job_url}

{footer}`,
	},
};

export const FOLLOW_UP_TEMPLATES: Record<Segment, EmailTemplate> = {
	P1: {
		id: "P1-followup",
		kind: "followup",
		subject: "{project} on Update Night",
		body: `Hi {greeting},

Following up once on my note about {project}'s page on Update Night. If you'd like to claim it, it's here: {listing_url}

${CLOSE_ONCE}

{footer}`,
	},
	P2: {
		id: "P2-followup",
		kind: "followup",
		subject: "Adding {project} to Update Night?",
		body: `Hi {greeting},

Following up once on my note about listing {project} on Update Night. If you'd like it listed, just reply "yes" and I'll add it.

${CLOSE_ONCE}

{footer}`,
	},
	S: {
		id: "S-followup",
		kind: "followup",
		subject: "{project} and {advisory_id}",
		body: `Hi {greeting},

Following up once in case my note about {advisory_id} in {project}'s dependencies got buried. If you've already upgraded {package}, please ignore this.

${CLOSE_ONCE}

{footer}`,
	},
	L: {
		id: "L-followup",
		kind: "followup",
		subject: "Launching {project} on Update Night",
		body: `Hi {greeting},

Following up once before {project}'s launch. Free launch days on Update Night go first come first served, so if you'd like one, it's worth booking soon.

${CLOSE_ONCE}

{footer}`,
	},
	F: {
		id: "F-followup",
		kind: "followup",
		subject: "Builder perks for {company}",
		body: `Hi {greeting},

Following up once on Update Night Builders. If you'd like to apply, reply here and I'll send you the steps.

${CLOSE_ONCE}

{footer}`,
	},
	J: {
		id: "J-followup",
		kind: "followup",
		subject: "Your {role_title} opening on Update Night",
		body: `Hi {greeting},

Following up once about the {role_title} role. If you'd like it on Update Night's job board, reply here and I'll send you the steps.

${CLOSE_ONCE}

{footer}`,
	},
};

export const REPLY_IDS = ["R1", "R2", "R3", "R4", "R5", "R6"] as const;
export type ReplyId = (typeof REPLY_IDS)[number];

export const REPLY_TEMPLATES: Record<ReplyId, EmailTemplate> = {
	R1: {
		id: "R1",
		kind: "reply",
		subject: "",
		body: `Hi {greeting},

Done, {project} is now on Update Night: {listing_url}

You can claim the page from there to edit it. Thanks for saying yes.

{footer}`,
	},
	R2: {
		id: "R2",
		kind: "reply",
		subject: "",
		body: `Hi {greeting},

Open {project}'s page, choose "Claim", and sign in. Once we confirm the claim, you can edit the page yourself. Here it is: {claim_url}

{footer}`,
	},
	R3: {
		id: "R3",
		kind: "reply",
		subject: "",
		body: `Hi {greeting},

Update Night is a directory and community where developers share what they build and find tools. Listing and claiming a page are free. There's an optional Pro plan, but a listing never needs it. You can look around here: {home_url}

{footer}`,
	},
	R4: {
		id: "R4",
		kind: "reply",
		subject: "",
		body: `Hi {greeting},

I found it on {email_source_url}, where it's listed as the contact address. I've removed it from our list, so you won't hear from us again.

{footer}`,
	},
	R5: {
		id: "R5",
		kind: "reply",
		subject: "",
		body: `Hi {greeting},

Add {company} as a project on Update Night, then apply from the Builders page. We review applications by hand, usually within a few days. Here it is: {builders_url}

{footer}`,
	},
	R6: {
		id: "R6",
		kind: "reply",
		subject: "",
		body: `Hi {greeting},

You can post the role here. It costs {job_price} for 30 days, paid by card at checkout: {post_job_url}

{footer}`,
	},
};

/** What each approved reply is for, shown in the inbox. */
export const REPLY_LABELS: Record<ReplyId, string> = {
	R1: "Listing added (after the page answers 200)",
	R2: "How to claim or edit",
	R3: "What is Update Night, is it free",
	R4: "Where did you get my address (suppresses it)",
	R5: "Builders steps (F)",
	R6: "Job post steps (J)",
};
