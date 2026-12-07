import { Button } from "@updatenight/ui/components/button";
import { AlignCenter, Columns2, GalleryHorizontal, LayoutGrid, List } from "lucide-react";
import { DiscoveryRow } from "@/components/discovery-row";
import { RequestToolDialog } from "@/components/request-tool-dialog";
import type { DiscoveryData, ViewMode } from "@/components/discovery-types";

export type {
	DiscoveryCategory,
	DiscoveryData,
	DiscoveryEntry,
	ViewMode,
} from "@/components/discovery-types";
export { DiscoveryCard } from "@/components/discovery-cards";
export { DiscoveryRow } from "@/components/discovery-row";

export function DiscoveryView({
	data,
	emptyMessage,
	viewMode = "carousel",
}: {
	data: DiscoveryData;
	emptyMessage: string;
	viewMode?: ViewMode;
}) {
	const { newItems, featuredItems, categories } = data;

	if (newItems.length === 0 && featuredItems.length === 0) {
		return (
			<div className="flex flex-col items-center gap-4 py-16 text-center">
				<p className="text-foreground/60 text-sm">{emptyMessage}</p>
				<RequestToolDialog label="Request one" prominent />
			</div>
		);
	}

	return (
		<>
			{featuredItems.length > 0 && (
				<DiscoveryRow
					items={featuredItems}
					title="Editor's Picks"
					viewMode={viewMode}
				/>
			)}
			<DiscoveryRow
				items={newItems}
				title="Latest Additions"
				viewMode={viewMode}
			/>
			{categories.map((cat) => (
				<DiscoveryRow
					badgeVariant="category"
					items={cat.items}
					key={cat.name}
					title={cat.name}
					viewMode={viewMode}
				/>
			))}
		</>
	);
}

export const VIEW_MODE_ICONS: Record<ViewMode, JSX.Element> = {
	carousel: <GalleryHorizontal className="h-4 w-4" />,
	grid: <LayoutGrid className="h-4 w-4" />,
	list: <List className="h-4 w-4" />,
	masonry: <Columns2 className="h-4 w-4" />,
};

export const VIEW_MODE_LABELS: Record<ViewMode, string> = {
	carousel: "Carousel",
	grid: "Grid",
	list: "List",
	masonry: "Masonry",
};

export function ViewModeToggle({
	mode,
	onChange,
	centered,
	onCenteredToggle,
}: {
	mode: ViewMode;
	onChange: (m: ViewMode) => void;
	centered: boolean;
	onCenteredToggle: () => void;
}) {
	const modes: ViewMode[] = ["carousel", "grid", "list", "masonry"];
	return (
		<div className="fixed bottom-20 left-1/2 z-50 -translate-x-1/2 flex items-center gap-1 rounded-full border border-border/60 bg-background/80 p-1.5 shadow-lg backdrop-blur-md sm:bottom-16">
			{modes.map((m) => (
				<Button
					aria-label={VIEW_MODE_LABELS[m]}
					variant="ghost"
					size="icon-sm"
					className={`rounded-full ${
						mode === m
							? "bg-foreground text-background shadow-sm hover:bg-foreground hover:text-background"
							: "text-foreground/50"
					}`}
					key={m}
					onClick={() => onChange(m)}
					title={VIEW_MODE_LABELS[m]}
				>
					{VIEW_MODE_ICONS[m]}
				</Button>
			))}
			<div className="mx-1 h-4 w-px bg-border/60" />
			<Button
				aria-label="Toggle centered layout"
				variant="ghost"
				size="icon-sm"
				className={`rounded-full ${
					centered
						? "bg-foreground text-background shadow-sm hover:bg-foreground hover:text-background"
						: "text-foreground/50"
				}`}
				onClick={onCenteredToggle}
				title="Centered layout"
			>
				<AlignCenter className="h-4 w-4" />
			</Button>
		</div>
	);
}
