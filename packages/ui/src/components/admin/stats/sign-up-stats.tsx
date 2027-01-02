import {
	ADMIN_PANEL_FILL,
	AdminSection,
} from "@updatenight/ui/components/admin/admin-page";
import { cn } from "@updatenight/ui/lib/utils";

export interface SignUpWeek {
	/** Monday and Sunday in Singapore, as YYYY-MM-DD. */
	from: string;
	signUps: number;
	to: string;
}

/** The sign-ups as GET /api/admin/stats answers them. */
export interface SignUpNumbers {
	steps: { acted: number; confirmed: number; signedUp: number };
	total: number;
	/** Oldest first; the last one is still running. */
	weeks: SignUpWeek[];
}

const number = new Intl.NumberFormat("en-US");
const percent = new Intl.NumberFormat("en-US", {
	maximumSignificantDigits: 2,
	style: "percent",
});
const day = new Intl.DateTimeFormat("en-GB", {
	day: "numeric",
	month: "short",
	timeZone: "UTC",
});
const dayOf = (date: string) => day.format(new Date(`${date}T00:00:00Z`));

export const plural = (value: number, one: string, many: string) =>
	`${number.format(value)} ${value === 1 ? one : many}`;

/** "12% of visitors", or a line that says there is nothing to compare with. */
export function shareOf(part: number, whole: number, name: string): string {
	return whole > 0
		? `${percent.format(part / whole)} of ${name}`
		: `No ${name}`;
}

/** One number of a panel: label, a muted line, then the figure. */
export function Figure({
	dot,
	label,
	note,
	value,
}: {
	dot?: string;
	label: string;
	note: string;
	value: number;
}) {
	return (
		<div className="flex min-w-0 flex-col">
			<span className="flex items-center gap-2 font-medium text-[15px] text-foreground">
				{dot && <span className={cn("size-2 shrink-0 rounded-full", dot)} />}
				{label}
			</span>
			<span className="mt-1 text-foreground/60 text-sm tabular-nums sm:text-[15px]">
				{note}
			</span>
			{/* At the bottom, so the figures of a row line up when a line wraps. */}
			<span className="mt-auto pt-4 text-[34px] text-foreground tabular-nums leading-none tracking-[-0.03em] sm:text-[40px]">
				{number.format(value)}
			</span>
		</div>
	);
}

function Weeks({ weeks }: { weeks: SignUpWeek[] }) {
	const most = Math.max(1, ...weeks.map((week) => week.signUps));
	const thisWeek = weeks.at(-1)?.from;
	return (
		<ol
			className={cn(
				"flex flex-col gap-3 rounded-2xl p-5 text-[15px] sm:p-7",
				ADMIN_PANEL_FILL
			)}
		>
			{weeks.toReversed().map((week) => (
				<li className="flex items-center gap-4" key={week.from}>
					<span className="w-32 shrink-0 text-foreground/60 tabular-nums sm:w-40">
						{week.from === thisWeek
							? "This week"
							: `${dayOf(week.from)} to ${dayOf(week.to)}`}
					</span>
					<span className="h-2 min-w-0 flex-1">
						{week.signUps > 0 && (
							<span
								className="block h-full rounded-full bg-sky-600 dark:bg-sky-500"
								style={{ width: `${(week.signUps / most) * 100}%` }}
							/>
						)}
					</span>
					<span className="w-10 shrink-0 text-right text-foreground tabular-nums">
						{number.format(week.signUps)}
					</span>
				</li>
			))}
		</ol>
	);
}

/** How visitors became members, and the sign-ups of the last weeks. */
export function SignUpStats({
	days,
	signUps: { steps, total, weeks },
	visitors,
}: {
	days: number;
	signUps: SignUpNumbers;
	visitors: number;
}) {
	return (
		<>
			<AdminSection
				description={`The last ${days} days. Real accounts only: the team and test accounts are left out.`}
				title="From visitor to member"
			>
				<div
					className={cn(
						"grid grid-cols-2 gap-x-6 gap-y-10 rounded-2xl p-7 sm:p-9 lg:grid-cols-4",
						ADMIN_PANEL_FILL
					)}
				>
					<Figure
						label="Visitors"
						note="Unique viewers of a page"
						value={visitors}
					/>
					<Figure
						label="Signed up"
						note={shareOf(steps.signedUp, visitors, "visitors")}
						value={steps.signedUp}
					/>
					<Figure
						label="Confirmed email"
						note={shareOf(steps.confirmed, steps.signedUp, "sign-ups")}
						value={steps.confirmed}
					/>
					<Figure
						label="First action"
						note={shareOf(steps.acted, steps.signedUp, "sign-ups")}
						value={steps.acted}
					/>
				</div>
			</AdminSection>

			<AdminSection
				description={`${plural(total, "real account", "real accounts")} in total. Weeks run from Monday to Sunday.`}
				title="Sign-ups per week"
			>
				<Weeks weeks={weeks} />
			</AdminSection>
		</>
	);
}
