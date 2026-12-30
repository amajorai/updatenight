"use client";

import { EmptyState } from "@updatenight/ui/components/empty";
import { cn } from "@updatenight/ui/lib/utils";
import { useMemo, useState } from "react";
import {
	type DiscoveryEntry,
	DiscoveryRow,
	DiscoveryShell,
} from "@/src/components/discovery";
import { SECTION_TITLE } from "@/src/components/gallery/gallery-classes";
import { PAGE_FRAME } from "@/src/components/page-shell";

interface Props {
	entries: DiscoveryEntry[];
}

const KIND_ORDER = ["tool", "skill", "mcp", "component-library"] as const;

const KIND_LABELS: Record<string, string> = {
	tool: "Tools",
	skill: "Agent skills",
	mcp: "MCP servers",
	"component-library": "Components",
};

export function BrandEntries({ entries }: Props) {
	const [activeKind, setActiveKind] = useState<string>("all");

	const kinds = useMemo(() => {
		const present = new Set(entries.map((entry) => entry.kind));
		return KIND_ORDER.filter((kind) => present.has(kind));
	}, [entries]);

	const filtered = useMemo(
		() =>
			activeKind === "all"
				? entries
				: entries.filter((entry) => entry.kind === activeKind),
		[activeKind, entries]
	);

	if (entries.length === 0) {
		return (
			<div className={PAGE_FRAME}>
				<EmptyState
					description="Tools from this publisher appear here once they are published."
					title="No published entries yet"
				/>
			</div>
		);
	}

	return (
		<section aria-labelledby="publisher-directory">
			<div
				className={cn(
					PAGE_FRAME,
					"mb-4 flex flex-wrap items-center justify-between gap-3"
				)}
			>
				<h2
					className={`flex items-baseline gap-2 ${SECTION_TITLE}`}
					id="publisher-directory"
				>
					<span>Directory</span>
					<span className="font-normal text-foreground/60 tabular-nums">
						· {filtered.length}
					</span>
				</h2>
				{kinds.length > 1 && (
					<fieldset
						aria-label="Filter by type"
						className="m-0 flex flex-wrap items-center gap-1.5 border-0 p-0"
					>
						<button
							aria-pressed={activeKind === "all"}
							className={cn(
								"inline-flex h-8 cursor-pointer items-center rounded-full px-3.5 font-medium text-[13px] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
								activeKind === "all"
									? "bg-foreground text-background"
									: "bg-frame text-foreground/70 hover:bg-frame-hover hover:text-foreground"
							)}
							onClick={() => setActiveKind("all")}
							type="button"
						>
							All
						</button>
						{kinds.map((kind) => (
							<button
								aria-pressed={activeKind === kind}
								className={cn(
									"inline-flex h-8 cursor-pointer items-center rounded-full px-3.5 font-medium text-[13px] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
									activeKind === kind
										? "bg-foreground text-background"
										: "bg-frame text-foreground/70 hover:bg-frame-hover hover:text-foreground"
								)}
								key={kind}
								onClick={() => setActiveKind(kind)}
								type="button"
							>
								{KIND_LABELS[kind] ?? kind}
							</button>
						))}
					</fieldset>
				)}
			</div>
			<DiscoveryShell defaultCentered defaultMode="grid" storageKey="profile">
				{({ viewMode }) => (
					// Room between the view switcher and the first row of cards.
					<div className="pt-2 sm:pt-6">
						<DiscoveryRow items={filtered} viewMode={viewMode} />
					</div>
				)}
			</DiscoveryShell>
		</section>
	);
}
