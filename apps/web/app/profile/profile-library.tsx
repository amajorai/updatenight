"use client";

import Link from "next/link";
import {
	type DiscoveryEntry,
	DiscoveryRow,
	DiscoveryShell,
} from "@/src/components/discovery";

interface Props {
	entries: DiscoveryEntry[];
	saveCount: number;
}

function ProfileLibraryContent({ entries, saveCount }: Props) {
	if (entries.length === 0) {
		return (
			<div className="py-16 text-center">
				<p className="mb-4 text-[15px] text-foreground/40">
					Nothing saved yet.
				</p>
				<Link
					className="rounded-full border border-border px-5 py-2 font-semibold text-foreground/70 text-sm transition-colors hover:bg-foreground/5"
					href="/tools"
				>
					Browse the catalog
				</Link>
			</div>
		);
	}

	return (
		<DiscoveryShell defaultCentered defaultMode="grid" storageKey="profile">
			{({ viewMode }) => (
				<>
					<DiscoveryRow
						href="/library"
						items={entries}
						title="Recent Saves"
						viewMode={viewMode}
					/>
					{saveCount > 6 && (
						<div className="pb-4 text-center">
							<Link
								className="text-primary text-sm hover:underline"
								href="/library"
							>
								View all {saveCount} saved →
							</Link>
						</div>
					)}
				</>
			)}
		</DiscoveryShell>
	);
}

export function ProfileLibrary({ entries, saveCount }: Props) {
	return <ProfileLibraryContent entries={entries} saveCount={saveCount} />;
}
