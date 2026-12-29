"use client";

import { DAILY_DIGEST_SOLD } from "@updatenight/config/newsletter";
import { Switch } from "@updatenight/ui/components/switch";
import { cn } from "@updatenight/ui/lib/utils";
import Link from "next/link";
import { type ReactNode, useId } from "react";
import type { CadenceChoice } from "@/src/lib/newsletter";

const UPGRADE_LINK =
	"font-medium text-foreground underline underline-offset-2 hover:no-underline";

function CadenceRow({
	checked,
	children,
	description,
	disabled,
	label,
	onCheckedChange,
}: {
	checked: boolean;
	/** A line under the description, such as the plan the cadence needs. */
	children?: ReactNode;
	description: string;
	disabled: boolean;
	label: string;
	onCheckedChange: (checked: boolean) => void;
}) {
	const id = useId();
	return (
		<div className="flex items-start justify-between gap-4 py-4 first:pt-0 last:pb-0">
			<div className="min-w-0">
				<p
					className="font-medium text-[14.5px] text-foreground"
					id={`${id}-label`}
				>
					{label}
				</p>
				<p
					className="mt-0.5 text-[13.5px] text-foreground/55 leading-relaxed"
					id={`${id}-description`}
				>
					{description}
				</p>
				{children}
			</div>
			<Switch
				aria-describedby={`${id}-description`}
				aria-labelledby={`${id}-label`}
				checked={checked}
				className="mt-0.5"
				disabled={disabled}
				onCheckedChange={onCheckedChange}
			/>
		</div>
	);
}

/**
 * The cadences a reader can switch: the weekly digest for everyone, the
 * daily digest for paid plans, and For You when the server offers it to this
 * reader (NEWSLETTER_FOR_YOU_ENABLED, an address linked to an account). Without the plan the daily switch is off
 * and points at the pricing page. While no plan sells the daily
 * (DAILY_DIGEST_SOLD) only the weekly switch shows. Used by the email
 * settings page and the account page.
 */
export function CadenceSwitches({
	className,
	dailyAvailable,
	disabled = false,
	onChange,
	value,
}: {
	className?: string;
	dailyAvailable: boolean;
	disabled?: boolean;
	onChange: (value: CadenceChoice) => void;
	value: CadenceChoice;
}) {
	return (
		<div className={cn("divide-y divide-border", className)}>
			<CadenceRow
				checked={value.weekly}
				description="The best tools and news of the week, every Saturday. Free."
				disabled={disabled}
				label="Weekly digest"
				onCheckedChange={(weekly) => onChange({ ...value, weekly })}
			/>
			{DAILY_DIGEST_SOLD && (
				<CadenceRow
					checked={dailyAvailable && value.daily}
					description="The stories and new tools of the day, every evening."
					disabled={disabled || !dailyAvailable}
					label="Daily digest"
					onCheckedChange={(daily) => onChange({ ...value, daily })}
				>
					{!dailyAvailable && (
						<p className="mt-1.5 text-[13.5px] text-foreground/70">
							The daily digest comes with a paid plan.{" "}
							<Link className={UPGRADE_LINK} href="/pricing">
								See plans
							</Link>
						</p>
					)}
				</CadenceRow>
			)}
			{value.forYou !== undefined && (
				<CadenceRow
					checked={value.forYou}
					description="Once a week: tools and stories picked from what you save, pick and follow here. Free."
					disabled={disabled}
					label="For You"
					onCheckedChange={(forYou) => onChange({ ...value, forYou })}
				/>
			)}
		</div>
	);
}
