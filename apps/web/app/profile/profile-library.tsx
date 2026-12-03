"use client";

import { EmptyState } from "@updatenight/ui/components/empty";
import Link from "next/link";
import {
	type DiscoveryEntry,
	DiscoveryRow,
	DiscoveryShell,
} from "@/src/components/discovery";
import {
	PRIMARY_ACTION,
	SECONDARY_ACTION,
} from "@/src/components/gallery/gallery-classes";

interface Props {
	entries: DiscoveryEntry[];
	saveCount: number;
}

function ProfileLibraryContent({ entries, saveCount }: Props) {
	if (entries.length === 0) {
		return (
			<div className="mx-auto w-full max-w-6xl px-4 pt-6 pb-16 sm:px-8">
				<EmptyState
					action={
						<Link className={PRIMARY_ACTION} href="/directory">
							Browse the catalog
						</Link>
					}
					className="bg-frame"
					title="Nothing saved yet"
				/>
			</div>
		);
	}

	return (
		<DiscoveryShell defaultCentered defaultMode="grid" storageKey="profile">
			{({ viewMode }) => (
				// Room between the view switcher and the row heading.
				<div className="pt-2 sm:pt-8">
					<DiscoveryRow
						href="/library"
						items={entries}
						title="Recent Saves"
						viewMode={viewMode}
					/>
					{saveCount > 6 && (
						<div className="pt-2 pb-4 text-center">
							<Link className={SECONDARY_ACTION} href="/library">
								View all {saveCount} saved
							</Link>
						</div>
					)}
				</div>
			)}
		</DiscoveryShell>
	);
}

export function ProfileLibrary({ entries, saveCount }: Props) {
	return <ProfileLibraryContent entries={entries} saveCount={saveCount} />;
}
