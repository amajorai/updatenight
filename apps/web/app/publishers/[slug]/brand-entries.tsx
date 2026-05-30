"use client";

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
			<p className="py-16 text-center text-foreground/40 text-sm">
				No published entries yet.
			</p>
		);
	}

	return (
		<DiscoveryShell defaultCentered defaultMode="grid" storageKey="profile">
			{({ viewMode }) => <DiscoveryRow items={entries} viewMode={viewMode} />}
		</DiscoveryShell>
	);
}
