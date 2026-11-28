"use client";

import { buttonVariants } from "@updatenight/ui/components/button";
import { EmptyState } from "@updatenight/ui/components/empty";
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
			<EmptyState
				action={
					<Link
						className={buttonVariants({ size: "sm", variant: "secondary" })}
						href="/tools"
					>
						Browse the catalog
					</Link>
				}
				title="Nothing saved yet"
			/>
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
