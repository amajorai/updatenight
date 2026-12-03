"use client";

import { EmptyState } from "@updatenight/ui/components/empty";
import {
	type DiscoveryEntry,
	DiscoveryRow,
	DiscoveryShell,
} from "@/src/components/discovery";

interface Props {
	entries: DiscoveryEntry[];
}

export function BrandEntries({ entries }: Props) {
	if (entries.length === 0) {
		return (
			<EmptyState
				description="Tools from this publisher appear here once they are published."
				title="No published entries yet"
			/>
		);
	}

	return (
		<DiscoveryShell defaultCentered defaultMode="grid" storageKey="profile">
			{({ viewMode }) => (
				// Room between the view switcher and the first row of cards.
				<div className="pt-2 sm:pt-8">
					<DiscoveryRow items={entries} viewMode={viewMode} />
				</div>
			)}
		</DiscoveryShell>
	);
}
