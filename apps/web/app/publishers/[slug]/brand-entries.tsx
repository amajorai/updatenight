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
			{({ viewMode }) => <DiscoveryRow items={entries} viewMode={viewMode} />}
		</DiscoveryShell>
	);
}
