import { cn } from "@updatenight/ui/lib/utils";
import { InfoIcon } from "lucide-react";
import type { ReactNode } from "react";

const WIDTHS = {
	/** Overview, settings and other reading pages: one calm centred column. */
	narrow: "max-w-[52rem] gap-12",
	/** Lists and data grids, which use the whole admin area. */
	wide: "max-w-none gap-6",
} as const;

/** The soft fill every admin panel sits on; there are no outlines in admin. */
export const ADMIN_PANEL_FILL = "bg-foreground/[0.04]";

/**
 * Put on the admin root. Soft (secondary) buttons are the same grey as the
 * panel fill, so on a panel (every panel is rounded-2xl) they take the page
 * colour instead and stay visible.
 */
export const ADMIN_ROOT_CLASS =
	"[&_.rounded-2xl_[data-slot=button].bg-secondary:hover]:bg-background/60 [&_.rounded-2xl_[data-slot=button].bg-secondary]:bg-background";

/**
 * One admin page: a plain column on the page background. `fill` lets a data
 * grid inside take the rest of the window height.
 */
export function AdminPage({
	children,
	className,
	fill = false,
	width = "wide",
}: {
	children: ReactNode;
	className?: string;
	fill?: boolean;
	width?: keyof typeof WIDTHS;
}) {
	return (
		<div
			className={cn(
				"mx-auto flex w-full flex-col",
				fill && "min-h-0 flex-1",
				WIDTHS[width],
				className
			)}
		>
			{children}
		</div>
	);
}

/** The admin page heading: a plain title, a muted line under it, actions right. */
export function AdminPageHeader({
	actions,
	subtitle,
	title,
}: {
	actions?: ReactNode;
	subtitle?: ReactNode;
	title: ReactNode;
}) {
	return (
		<div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
			<div className="min-w-0">
				<h1 className="font-medium text-[30px] text-foreground leading-[1.1] tracking-[-0.025em] sm:text-[34px]">
					{title}
				</h1>
				{subtitle && (
					<p className="mt-3 max-w-2xl text-[16px] text-foreground/70 leading-relaxed">
						{subtitle}
					</p>
				)}
			</div>
			{actions && (
				<div className="flex shrink-0 flex-wrap items-center gap-2 sm:pt-2">
					{actions}
				</div>
			)}
		</div>
	);
}

/** A short count or status line that sits where the page actions go. */
export function AdminPageMeta({ children }: { children: ReactNode }) {
	return (
		<span className="text-[15px] text-foreground/50 tabular-nums">
			{children}
		</span>
	);
}

/** A titled part of an admin page, with an optional text action on the right. */
export function AdminSection({
	action,
	children,
	className,
	description,
	title,
}: {
	action?: ReactNode;
	children: ReactNode;
	className?: string;
	description?: ReactNode;
	title: ReactNode;
}) {
	return (
		<section className={cn("flex flex-col gap-5", className)}>
			<div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
				<div className="min-w-0">
					<h2 className="font-medium text-[20px] text-foreground tracking-[-0.015em]">
						{title}
					</h2>
					{description && (
						<p className="mt-1 max-w-xl text-foreground/55 text-sm leading-relaxed">
							{description}
						</p>
					)}
				</div>
				{action && (
					<div className="flex shrink-0 items-center gap-2 font-medium text-[15px]">
						{action}
					</div>
				)}
			</div>
			{children}
		</section>
	);
}

/** A soft filled panel: the only container admin pages use. */
export function AdminPanel({
	children,
	className,
}: {
	children: ReactNode;
	className?: string;
}) {
	return (
		<div className={cn("rounded-2xl p-5 sm:p-6", ADMIN_PANEL_FILL, className)}>
			{children}
		</div>
	);
}

const NOTICE_TONES = {
	info: "bg-[#e9f0fd] text-[#173a7a] dark:bg-sky-400/10 dark:text-sky-100",
	neutral: `${ADMIN_PANEL_FILL} text-foreground/70`,
	success: "bg-emerald-500/10 text-emerald-950 dark:text-emerald-100",
	warning: "bg-amber-500/15 text-amber-950 dark:text-amber-100",
} as const;

export type AdminNoticeTone = keyof typeof NOTICE_TONES;

/** One line of status across the page; the tint carries the meaning. */
export function AdminNotice({
	action,
	children,
	className,
	tone = "neutral",
}: {
	action?: ReactNode;
	children: ReactNode;
	className?: string;
	tone?: AdminNoticeTone;
}) {
	return (
		<div
			className={cn(
				"flex flex-wrap items-center gap-x-4 gap-y-1 rounded-2xl px-6 py-5 text-[15px] leading-relaxed",
				NOTICE_TONES[tone],
				className
			)}
		>
			{tone === "info" && <InfoIcon aria-hidden className="size-5 shrink-0" />}
			{/* A div, not a p: a notice may hold block content such as a list. */}
			<div className="min-w-0 flex-1">
				{children}
				{action && (
					<span className="ml-2 font-medium underline underline-offset-4">
						{action}
					</span>
				)}
			</div>
		</div>
	);
}
