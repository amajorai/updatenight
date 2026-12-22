"use client";

import { REFERRAL_YEARLY_REWARD_CAP } from "@updatenight/types/referral";
import { useTimeZone } from "@updatenight/ui/components/time-zone";
import { cn } from "@updatenight/ui/lib/utils";
import { Check, Copy, Gift, Hourglass, Share2, UserPlus } from "lucide-react";
import {
	type CSSProperties,
	type ReactNode,
	useEffect,
	useRef,
	useState,
} from "react";
import {
	friendNote,
	inviteShareLinks,
	moonCounts,
	REFERRAL_STATUS_HUE,
	type ReferralSummary,
	referralCopy,
} from "@/src/lib/referral/program";
import "./referral.css";
import { PAGE_FRAME, PAGE_TOP } from "@/src/components/page-shell";

const DISPLAY_FONT = "[font-family:var(--font-display),var(--font-geist-sans)]";
const MOON_STEP = 52;
const MOON_RADIUS = 17;
const MOON_WIDTH =
	MOON_STEP * (REFERRAL_YEARLY_REWARD_CAP - 1) + MOON_RADIUS * 2 + 8;
const MOONS = Array.from(
	{ length: REFERRAL_YEARLY_REWARD_CAP },
	(_, index) => index
);

/**
 * Twelve moons, one per free month of a year. Lit: earned. Half lit: a
 * friend who paid and is in the 14-day wait. Ring: still open. The next open
 * moon turns slowly.
 */
function TwelveMoons({
	className,
	earned,
	waiting,
}: {
	className?: string;
	earned: number;
	waiting: number;
}) {
	const { lit, half } = moonCounts(earned, waiting);
	return (
		<svg
			aria-label={`${lit} of ${REFERRAL_YEARLY_REWARD_CAP} free months earned in the last 12 months${half ? `, ${half} on the way` : ""}`}
			className={cn("h-auto w-full", className)}
			role="img"
			viewBox={`0 0 ${MOON_WIDTH} 70`}
		>
			{MOONS.map((i) => {
				// The row arcs gently, like the moon crossing the sky.
				const t = i / (REFERRAL_YEARLY_REWARD_CAP - 1);
				const cx = MOON_RADIUS + 4 + i * MOON_STEP;
				const cy = 22 + 26 * (2 * t - 1) ** 2;
				const style = { "--i": i } as CSSProperties;
				if (i < lit) {
					return (
						<g className="un-moon-lit" key={i} style={style}>
							<circle
								cx={cx}
								cy={cy}
								fill="oklch(0.92 0.09 85 / 0.16)"
								r={MOON_RADIUS + 7}
							/>
							<circle
								cx={cx}
								cy={cy}
								fill="oklch(0.92 0.09 85 / 0.22)"
								r={MOON_RADIUS + 3}
							/>
							<circle cx={cx} cy={cy} r={MOON_RADIUS} />
							<circle
								cx={cx - 5}
								cy={cy - 4}
								fill="oklch(0.86 0.04 85)"
								r={3.2}
							/>
							<circle
								cx={cx + 6}
								cy={cy + 5}
								fill="oklch(0.86 0.04 85)"
								r={2.2}
							/>
						</g>
					);
				}
				if (i < lit + half) {
					return (
						<g key={i}>
							<circle
								className="un-moon-open"
								cx={cx}
								cy={cy}
								r={MOON_RADIUS}
							/>
							<path
								className="un-moon-wait"
								d={`M${cx},${cy - MOON_RADIUS} A${MOON_RADIUS},${MOON_RADIUS} 0 0 1 ${cx},${cy + MOON_RADIUS} A${MOON_RADIUS * 0.45},${MOON_RADIUS} 0 0 0 ${cx},${cy - MOON_RADIUS}Z`}
								style={style}
							/>
						</g>
					);
				}
				return (
					<circle
						className={cn("un-moon-open", i === lit + half && "un-moon-next")}
						cx={cx}
						cy={cy}
						key={i}
						r={MOON_RADIUS}
					/>
				);
			})}
		</svg>
	);
}

function Stat({
	icon,
	label,
	value,
}: {
	icon: ReactNode;
	label: string;
	value: number;
}) {
	return (
		<div className="flex items-center gap-3 rounded-2xl border border-border/70 bg-card px-3 py-3 sm:px-4 sm:py-3.5">
			<span className="grid size-9 shrink-0 place-items-center rounded-full bg-foreground/[0.06] text-foreground/70 max-sm:hidden">
				{icon}
			</span>
			<div className="min-w-0">
				<p
					className={cn(
						"font-semibold text-[22px] text-foreground leading-none tracking-tight",
						DISPLAY_FONT
					)}
				>
					{value}
				</p>
				<p className="mt-1 text-[12px] text-foreground/55 leading-tight sm:text-[12.5px]">
					{label}
				</p>
			</div>
		</div>
	);
}

/** The invite link with its copy button, on the night hero. */
function CopyInviteLink({ link }: { link: string }) {
	const [copied, setCopied] = useState(false);
	const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

	useEffect(
		() => () => {
			if (timer.current) {
				clearTimeout(timer.current);
			}
		},
		[]
	);

	const copy = async () => {
		try {
			await navigator.clipboard.writeText(link);
		} catch {
			// No clipboard access: the field is selectable, so the visitor can copy by hand.
			return;
		}
		setCopied(true);
		if (timer.current) {
			clearTimeout(timer.current);
		}
		timer.current = setTimeout(() => setCopied(false), 2000);
	};

	return (
		<div className="mt-5 flex items-center gap-2 rounded-2xl bg-white/10 p-1.5 ring-1 ring-white/15 sm:mt-6">
			<input
				aria-label="Your invite link"
				className="min-w-0 flex-1 truncate bg-transparent px-3 text-[14px] text-white outline-none sm:text-[15px]"
				onFocus={(event) => event.currentTarget.select()}
				readOnly
				value={link}
			/>
			<button
				className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-white px-4 font-medium text-[14px] text-[oklch(0.2_0.03_270)] outline-none hover:bg-white/90 focus-visible:ring-2 focus-visible:ring-white/70"
				onClick={copy}
				type="button"
			>
				{copied ? (
					<Check aria-hidden="true" className="size-4" />
				) : (
					<Copy aria-hidden="true" className="size-4" />
				)}
				<span aria-live="polite">{copied ? "Copied" : "Copy your link"}</span>
			</button>
		</div>
	);
}

const shareItemClass =
	"inline-flex h-9 items-center gap-1.5 rounded-full border border-border/70 bg-card px-3.5 font-medium text-[13px] text-foreground/75 outline-none transition-colors hover:bg-foreground/5 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring";

/** Share targets for the invite link, and the phone's own share sheet. */
function ShareRow({ link, text }: { link: string; text: string }) {
	const [canNativeShare, setCanNativeShare] = useState(false);

	useEffect(() => {
		setCanNativeShare(typeof navigator.share === "function");
	}, []);

	const nativeShare = async () => {
		try {
			await navigator.share({ title: "Update Night", text, url: link });
		} catch {
			// Closed without sharing.
		}
	};

	return (
		<div className="flex flex-wrap items-center gap-2">
			<span className="mr-1 text-[13px] text-foreground/55">Share on</span>
			{inviteShareLinks(link, text).map((item) => (
				<a
					className={shareItemClass}
					href={item.href}
					key={item.network}
					rel="noopener noreferrer"
					target="_blank"
				>
					{item.label}
				</a>
			))}
			{canNativeShare && (
				<button className={shareItemClass} onClick={nativeShare} type="button">
					<Share2 aria-hidden="true" className="size-3.5" />
					More apps
				</button>
			)}
		</div>
	);
}

/**
 * `/account/referrals`. The server reads the user's code, counts and friends
 * and passes them in; nothing here fetches. Friend labels are masked on the
 * server. What the page promises follows what is switched on (`referralCopy`).
 * Layout and motion come from the growth design handoff.
 */
export function ReferralDashboard({
	link,
	summary,
}: {
	/** The invite link, `<site>/r/<code>`. */
	link: string;
	summary: ReferralSummary;
}) {
	const flags = {
		discountReady: summary.discountReady,
		rewardsEnabled: summary.rewardsEnabled,
	};
	const copy = referralCopy(flags);
	const { known, zone } = useTimeZone();
	const { counts, friends } = summary;
	const waiting = counts.qualified;
	const earned = Math.min(summary.earnedThisYear, REFERRAL_YEARLY_REWARD_CAP);
	const joined = counts.pending + counts.qualified + counts.rewarded;
	const shown = friends.length;
	const total = joined + counts.rejected;

	return (
		<div
			className={`${PAGE_FRAME} ${PAGE_TOP} flex flex-col gap-6 pb-6 sm:pb-10`}
		>
			{/* The invitation: a night sky in both themes, like the share image. */}
			<section className="un-invite-banner relative overflow-hidden rounded-[28px] px-5 pt-7 pb-5 text-white sm:px-8 sm:pt-9 sm:pb-7">
				<div
					aria-hidden="true"
					className="un-referral-stars pointer-events-none absolute inset-0"
				/>
				<div
					aria-hidden="true"
					className="un-referral-glow pointer-events-none absolute inset-x-0 -bottom-24 h-48"
				/>
				<div className="relative">
					<p className="font-medium text-[11px] text-white/55 uppercase tracking-[0.14em]">
						Invite friends
					</p>
					<h1
						className={cn(
							"mt-2 font-extrabold text-[38px] leading-[0.95] tracking-[-0.035em] [font-stretch:80%] sm:text-[56px]",
							DISPLAY_FONT
						)}
					>
						{flags.discountReady && flags.rewardsEnabled ? (
							<>
								Give a month,
								<br className="sm:hidden" />{" "}
								<span className="un-referral-accent">get a month</span>
							</>
						) : (
							<span className="un-referral-accent">{copy.title}</span>
						)}
					</h1>
					<p className="mt-3 max-w-[34rem] text-[15px] text-white/75 leading-snug sm:text-[16px]">
						{copy.intro}
					</p>

					{summary.rewardsEnabled && (
						<>
							<TwelveMoons
								className="mt-6 sm:mt-7"
								earned={earned}
								waiting={waiting}
							/>
							<p className="mt-1.5 text-[13px] text-white/60">
								<span className="font-semibold text-white">
									{earned} of {REFERRAL_YEARLY_REWARD_CAP}
								</span>{" "}
								free months earned in the last 12 months
								{waiting > 0 && `, ${waiting} on the way`}
								{earned >= REFERRAL_YEARLY_REWARD_CAP &&
									". That is the most for a year."}
							</p>
						</>
					)}

					<CopyInviteLink link={link} />
				</div>
			</section>

			<ShareRow link={link} text={copy.shareText} />

			<div className="grid grid-cols-3 gap-2 sm:gap-2.5">
				<Stat
					icon={<UserPlus aria-hidden="true" className="size-4" />}
					label="Friends signed up"
					value={joined}
				/>
				<Stat
					icon={<Hourglass aria-hidden="true" className="size-4" />}
					label={
						summary.rewardsEnabled ? "In the 14-day wait" : "Friends who paid"
					}
					value={waiting}
				/>
				<Stat
					icon={<Gift aria-hidden="true" className="size-4" />}
					label="Free months earned"
					value={counts.rewarded}
				/>
			</div>

			<section>
				<h2 className="font-semibold text-[17px] text-foreground tracking-tight">
					Your friends
				</h2>
				{shown === 0 ? (
					<p className="mt-2 rounded-2xl border border-border border-dashed px-4 py-6 text-center text-[14px] text-foreground/55">
						Nobody yet. Send your link to a friend who builds with AI.
					</p>
				) : (
					<ul className="mt-2 divide-y divide-border/70 overflow-hidden rounded-2xl border border-border/70 bg-card">
						{friends.map((friend) => (
							<li className="flex items-center gap-3 px-4 py-3" key={friend.id}>
								<span
									aria-hidden="true"
									className="un-status-dot size-2.5 shrink-0 rounded-full"
									data-status={friend.status}
									style={
										{
											"--h": REFERRAL_STATUS_HUE[friend.status],
										} as CSSProperties
									}
								/>
								<div className="min-w-0 flex-1">
									<p className="truncate font-medium text-[14px] text-foreground">
										{friend.label}
									</p>
									<p
										className={cn(
											"truncate text-[12.5px] text-foreground/55",
											!known && "invisible"
										)}
										suppressHydrationWarning
									>
										{friendNote(friend, flags, zone)}
									</p>
								</div>
							</li>
						))}
					</ul>
				)}
				{total > shown && shown > 0 && (
					<p className="mt-2 text-[12.5px] text-foreground/45">
						Showing the latest {shown} of {total}.
					</p>
				)}
			</section>

			{copy.steps && (
				<section className="grid gap-2.5 sm:grid-cols-3">
					{copy.steps.map((step, index) => (
						<div
							className="rounded-2xl bg-foreground/[0.035] px-4 py-3.5"
							key={step.title}
						>
							<p
								className={cn(
									"font-bold text-[22px] text-foreground/25 leading-none",
									DISPLAY_FONT
								)}
							>
								{index + 1}
							</p>
							<p className="mt-2 font-semibold text-[14px] text-foreground">
								{step.title}
							</p>
							<p className="mt-0.5 text-[13px] text-foreground/60 leading-snug">
								{step.text}
							</p>
						</div>
					))}
				</section>
			)}

			{copy.finePrint && (
				<p className="text-[12.5px] text-foreground/45 leading-relaxed">
					{copy.finePrint}
				</p>
			)}
		</div>
	);
}
