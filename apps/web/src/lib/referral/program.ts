// What the referral pages say and show. Pure rules, shared by the account
// page, the invite banner and their tests.
//
// The copy never promises more than the server has switched on: the discount
// of a referred friend is mentioned only while it is set up, and a free month
// for the referrer only while rewards are enabled.

import {
	normalizeReferralCode,
	REFERRAL_COOKIE_MAX_AGE_SECONDS,
	REFERRAL_REFUND_WINDOW_DAYS,
	REFERRAL_YEARLY_REWARD_CAP,
	type ReferralStatus,
} from "@updatenight/types/referral";

export interface ReferralFriend {
	id: string;
	joinedAt: string;
	/** Masked on the server, such as "ma•••". Never a name or an address. */
	label: string;
	paidAt?: string;
	reason?: string;
	rewardDueAt?: string;
	rewardedAt?: string;
	status: ReferralStatus;
}

/** The answer of `GET /api/referrals/me`. */
export interface ReferralSummary {
	cap: number;
	code: string;
	counts: Record<ReferralStatus, number>;
	/** The discount of referred friends is set up on the server. */
	discountReady: boolean;
	/** Free months earned in the last 365 days, the window of the yearly cap. */
	earnedThisYear: number;
	friends: ReferralFriend[];
	/** REFERRAL_REWARDS_ENABLED is on: free months are granted. */
	rewardsEnabled: boolean;
}

export interface ProgramFlags {
	discountReady: boolean;
	rewardsEnabled: boolean;
}

export interface ReferralCopy {
	finePrint: string | null;
	intro: string;
	/** The prefilled post of the share buttons. */
	shareText: string;
	/** Shown only while rewards are granted. */
	steps: { text: string; title: string }[] | null;
	title: string;
}

const SHARE_BASE = "I use Update Night to find AI tools and MCP servers.";
const COOKIE_DAYS = REFERRAL_COOKIE_MAX_AGE_SECONDS / 86_400;

function introFor({ discountReady, rewardsEnabled }: ProgramFlags): string {
	if (discountReady && rewardsEnabled) {
		return `Friends who join with your link get their first month of Pro free. Once they have paid and ${REFERRAL_REFUND_WINDOW_DAYS} days have passed, you get a month free too.`;
	}
	if (discountReady) {
		return "Friends who join with your link get their first month of Pro free. Free months for you are not switched on yet. Friends who join now are counted here.";
	}
	if (rewardsEnabled) {
		return `Once a friend who joined with your link has paid for Pro and ${REFERRAL_REFUND_WINDOW_DAYS} days have passed, you get a month of Pro free.`;
	}
	return "Share your link. Friends who join with it are counted here. Rewards for invites are not switched on yet.";
}

/** The words of the account page for what is switched on. */
export function referralCopy(flags: ProgramFlags): ReferralCopy {
	const { discountReady, rewardsEnabled } = flags;
	return {
		title:
			discountReady && rewardsEnabled
				? "Give a month, get a month"
				: "Invite friends",
		intro: introFor(flags),
		shareText: discountReady
			? `${SHARE_BASE} Join with my link and your first month of Pro is free.`
			: `${SHARE_BASE} Join with my link.`,
		steps: rewardsEnabled
			? [
					{
						title: "Share your link",
						text: `Anyone who opens it in the next ${COOKIE_DAYS} days counts as yours.`,
					},
					{
						title: "They join Pro",
						text: discountReady
							? "Their first month is free. They keep Pro only if they want it."
							: "They pick the monthly Pro plan and pay for it.",
					},
					{
						title: "You get a month",
						text: `Added ${REFERRAL_REFUND_WINDOW_DAYS} days after their first payment, up to ${REFERRAL_YEARLY_REWARD_CAP} a year.`,
					},
				]
			: null,
		finePrint: rewardsEnabled
			? "Your own accounts do not count. A month is not added if the payment is refunded."
			: null,
	};
}

const DAY_FORMAT = new Intl.DateTimeFormat("en-GB", {
	day: "numeric",
	month: "short",
	timeZone: "UTC",
});

/** "5 Dec". The same text on the server and in every browser. */
export function formatReferralDay(iso: string | undefined): string | null {
	if (!iso) {
		return null;
	}
	const date = new Date(iso);
	return Number.isNaN(date.getTime()) ? null : DAY_FORMAT.format(date);
}

/** Dot hue per status: one hue each, as in the design. */
export const REFERRAL_STATUS_HUE: Record<ReferralStatus, number> = {
	pending: 72,
	qualified: 276,
	rewarded: 152.9,
	rejected: 0,
};

/** One line under a friend's label. */
export function friendNote(
	friend: ReferralFriend,
	flags: ProgramFlags
): string {
	switch (friend.status) {
		case "qualified": {
			if (!flags.rewardsEnabled) {
				return "Paid. Free months are not switched on yet.";
			}
			const due = formatReferralDay(friend.rewardDueAt);
			return due
				? `Paid, your month is due from ${due}`
				: `Paid, in the ${REFERRAL_REFUND_WINDOW_DAYS}-day wait`;
		}
		case "rewarded": {
			const added = formatReferralDay(friend.rewardedAt);
			return added ? `Free month added ${added}` : "Free month added";
		}
		case "rejected": {
			if (friend.reason === "refunded") {
				return "Not counted, the payment was refunded";
			}
			if (friend.reason === "yearly_cap") {
				return `Not counted, you reached ${REFERRAL_YEARLY_REWARD_CAP} for this year`;
			}
			return "Not counted";
		}
		default:
			return "Signed up";
	}
}

export interface InviteShareLink {
	href: string;
	label: string;
	network: "email" | "linkedin" | "telegram" | "whatsapp" | "x";
}

/**
 * Share targets for an invite link. Every value is percent encoded; the link
 * and the text are never put into an address as they are.
 */
export function inviteShareLinks(
	link: string,
	text: string
): InviteShareLink[] {
	const e = encodeURIComponent;
	return [
		{
			network: "x",
			label: "X",
			href: `https://x.com/intent/tweet?text=${e(text)}&url=${e(link)}`,
		},
		{
			network: "linkedin",
			label: "LinkedIn",
			href: `https://www.linkedin.com/sharing/share-offsite/?url=${e(link)}`,
		},
		{
			network: "whatsapp",
			label: "WhatsApp",
			href: `https://wa.me/?text=${e(`${text} ${link}`)}`,
		},
		{
			network: "telegram",
			label: "Telegram",
			href: `https://t.me/share/url?url=${e(link)}&text=${e(text)}`,
		},
		{
			network: "email",
			label: "Email",
			href: `mailto:?subject=${e("Join me on Update Night")}&body=${e(`${text}\n\n${link}`)}`,
		},
	];
}

/** Where the closed invite banner is remembered (a time, nothing else). */
export const INVITE_BANNER_CLOSED_KEY = "un_invite_closed";
const BANNER_CLOSED_MS = REFERRAL_COOKIE_MAX_AGE_SECONDS * 1000;
// The banner points at /pricing, so it is not shown there. The other two
// never show site chrome of their own.
const BANNER_HIDDEN_PATHS = ["/pricing", "/embed", "/r"];

/** The stored closing time, or null when the text is not one. */
export function parseBannerClosedAt(
	text: string | null | undefined
): number | null {
	if (!text || text.length > 16) {
		return null;
	}
	const time = Number(text);
	return Number.isSafeInteger(time) && time > 0 ? time : null;
}

/**
 * The invite banner is for a signed-out visitor who came through a friend's
 * link, while the friend's discount is really set up. It stays away on
 * /pricing and for 60 days after it was closed.
 */
export function inviteBannerVisible(input: {
	closedAt: number | null;
	invited: boolean;
	now: number;
	offer: boolean;
	pathname: string;
	signedIn: boolean;
}): boolean {
	if (!(input.invited && input.offer) || input.signedIn) {
		return false;
	}
	const hiddenHere = BANNER_HIDDEN_PATHS.some(
		(path) => input.pathname === path || input.pathname.startsWith(`${path}/`)
	);
	if (hiddenHere) {
		return false;
	}
	// A closing time in the future is not ours and hides nothing.
	const closedFor = input.closedAt === null ? null : input.now - input.closedAt;
	return !(
		closedFor !== null &&
		closedFor >= 0 &&
		closedFor < BANNER_CLOSED_MS
	);
}

/** The tab's copy of the signed-in user's code, as `<user id>:<code>`. */
export const SHARE_REF_CACHE_KEY = "un_share_ref";

export function encodeCachedShareRef(userId: string, code: string): string {
	return `${userId}:${code}`;
}

/** The cached code, only when it was stored for this very user. */
export function parseCachedShareRef(
	text: string | null | undefined,
	userId: string
): string | null {
	if (!(text && userId) || text.length > 200) {
		return null;
	}
	const prefix = `${userId}:`;
	if (!text.startsWith(prefix)) {
		return null;
	}
	const code = text.slice(prefix.length);
	return normalizeReferralCode(code) === code ? code : null;
}

/** Moons of the account page: earned, waiting and still open, twelve in all. */
export function moonCounts(
	earnedThisYear: number,
	waiting: number
): { lit: number; half: number; open: number } {
	const whole = (value: number) =>
		Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
	const lit = Math.min(whole(earnedThisYear), REFERRAL_YEARLY_REWARD_CAP);
	const half = Math.min(whole(waiting), REFERRAL_YEARLY_REWARD_CAP - lit);
	return { lit, half, open: REFERRAL_YEARLY_REWARD_CAP - lit - half };
}
