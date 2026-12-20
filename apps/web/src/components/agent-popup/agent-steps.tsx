"use client";

import { ToolRowBase } from "@updatenight/ui/components/agent-elements/tools/tool-row-base";
import { cn } from "@updatenight/ui/lib/utils";
import { ArrowUpRight, Check, CircleSlash, Search, X } from "lucide-react";
import Link from "next/link";
import {
	countLine,
	type StepLink,
	type StepStatus,
	stepView,
} from "./agent-steps-data";

const STATUS_ICONS: Record<StepStatus, typeof Check> = {
	done: Check,
	failed: X,
	running: Search,
	stopped: CircleSlash,
};

const linkRow =
	"flex min-h-9 min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-[13px] outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring";

/** A page the step found. Pages of the site open in this tab. */
export function StepLinkRow({ item }: { item: StepLink }) {
	const content = (
		<>
			<span className="min-w-0 flex-1">
				<span className="block truncate text-foreground">{item.label}</span>
				{item.detail ? (
					<span className="block truncate text-muted-foreground">
						{item.detail}
					</span>
				) : null}
			</span>
			{item.external ? (
				<ArrowUpRight
					aria-hidden="true"
					className="size-3.5 shrink-0 text-muted-foreground"
				/>
			) : null}
		</>
	);
	if (item.external) {
		return (
			<a
				className={linkRow}
				href={item.href}
				rel="noopener noreferrer"
				target="_blank"
			>
				{content}
			</a>
		);
	}
	return (
		<Link className={linkRow} href={item.href}>
			{content}
		</Link>
	);
}

/**
 * One read step of the agent: what it looked at and how much it found. It
 * opens to the pages it found.
 */
export function AgentStep({
	chatStatus,
	part,
}: {
	chatStatus?: string;
	part: Record<string, unknown> & { type: string };
}) {
	const step = stepView(part, chatStatus);
	const Icon = STATUS_ICONS[step.status];
	const detail =
		step.error ??
		(step.status === "stopped" ? "Stopped" : countLine(step.count));
	return (
		<div className="un-agent-step">
			<ToolRowBase
				completeLabel={step.label}
				detail={detail || undefined}
				expandable={step.links.length > 0}
				icon={
					<Icon
						aria-hidden="true"
						className={cn(
							"size-3 shrink-0",
							step.status === "failed" && "text-destructive"
						)}
					/>
				}
				isAnimating={step.status === "running"}
				shimmerLabel={step.label}
			>
				<ul className="flex flex-col gap-0.5 pl-3">
					{step.links.map((item) => (
						<li key={item.href}>
							<StepLinkRow item={item} />
						</li>
					))}
				</ul>
			</ToolRowBase>
		</div>
	);
}
