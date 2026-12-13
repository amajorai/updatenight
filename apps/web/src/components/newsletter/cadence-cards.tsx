import { DAILY_DIGEST_SOLD } from "@updatenight/config/newsletter";
import { cn } from "@updatenight/ui/lib/utils";
import Link from "next/link";
import type { ReactNode } from "react";
import {
	EYEBROW,
	PANEL,
	QUIET_LINK,
} from "@/src/components/gallery/gallery-classes";

const WEEKLY_TEXT =
	"The tools and news of the week that are worth your time: the stories in order of how much they matter, a few picks from the directory and what people are talking about.";

function CadenceCard({
	children,
	eyebrow,
	text,
	title,
}: {
	children?: ReactNode;
	eyebrow: string;
	text: string;
	title: string;
}) {
	return (
		<div className={cn(PANEL, "flex flex-col")}>
			<p className={EYEBROW}>{eyebrow}</p>
			<h2 className="mt-3 font-display font-normal text-[30px] text-foreground leading-none tracking-[-0.01em]">
				{title}
			</h2>
			<p className="mt-3 text-[14.5px] text-foreground/65 leading-relaxed">
				{text}
			</p>
			{children && <div className="mt-auto pt-5">{children}</div>}
		</div>
	);
}

/**
 * What a reader gets: the weekly digest for everyone, the daily digest with
 * a paid plan. A member whose plan has the daily digest is sent to the
 * account page to turn it on; everyone else to the plans. While no plan
 * sells the daily (DAILY_DIGEST_SOLD), only the weekly card shows.
 */
export function CadenceCards({ dailyAvailable }: { dailyAvailable: boolean }) {
	if (!DAILY_DIGEST_SOLD) {
		return (
			<CadenceCard
				eyebrow="Free · every Saturday"
				text={WEEKLY_TEXT}
				title="Weekly digest"
			/>
		);
	}
	return (
		<div className="grid gap-4 sm:grid-cols-2">
			<CadenceCard
				eyebrow="Free · every Saturday"
				text={WEEKLY_TEXT}
				title="Weekly digest"
			/>
			<CadenceCard
				eyebrow="Paid plans · every evening"
				text="The stories and new tools of the day, so you hear about a release on the evening it ships. It comes with every paid plan."
				title="Daily digest"
			>
				{dailyAvailable ? (
					<Link className={QUIET_LINK} href="/account">
						Your plan includes it. Turn it on in your account
					</Link>
				) : (
					<Link className={QUIET_LINK} href="/pricing">
						See plans
					</Link>
				)}
			</CadenceCard>
		</div>
	);
}
