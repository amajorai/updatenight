"use client";

import { EmptyState } from "@updatenight/ui/components/empty";
import {
	type DiscoveryEntry,
	DiscoveryRow,
	DiscoveryShell,
} from "@/src/components/discovery";
import { PageHeader } from "@/src/components/page-header";

interface Props {
	publishers: DiscoveryEntry[];
}

export function PublishersClient({ publishers }: Props) {
	return (
		<DiscoveryShell storageKey="discovery">
			{({ viewMode }) => (
				<>
					<PageHeader
						className="mb-6 pt-8"
						subtitle="Companies and organizations behind the tools in our catalog."
						title="Publishers"
					/>

					{publishers.length === 0 ? (
						<EmptyState
							description="Companies and makers appear here once their tools are in the catalog."
							title="No publishers yet"
						/>
					) : (
						<DiscoveryRow items={publishers} viewMode={viewMode} />
					)}
				</>
			)}
		</DiscoveryShell>
	);
}
