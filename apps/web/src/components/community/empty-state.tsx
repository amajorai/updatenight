import type { LucideIcon } from "lucide-react";
import Link from "next/link";

export function EmptyState({
	actionHref,
	actionLabel,
	description,
	icon: Icon,
	title,
}: {
	actionHref: string;
	actionLabel: string;
	description: string;
	icon: LucideIcon;
	title: string;
}) {
	return (
		<div className="rounded-2xl border border-border border-dashed bg-foreground/[0.015] px-6 py-10 text-center">
			<div className="mx-auto flex size-11 items-center justify-center rounded-2xl bg-foreground/5 text-foreground/60">
				<Icon className="size-5" />
			</div>
			<h2 className="mt-4 font-semibold text-base">{title}</h2>
			<p className="mx-auto mt-2 max-w-sm text-foreground/55 text-sm leading-relaxed">
				{description}
			</p>
			<Link
				className="mt-5 inline-flex items-center justify-center rounded-full bg-foreground px-4 py-2 font-semibold text-background text-xs transition-opacity hover:opacity-80"
				href={actionHref}
			>
				{actionLabel}
			</Link>
		</div>
	);
}
