"use client";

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
						<p className="py-16 text-center text-foreground/40 text-sm">
							No publishers yet.
						</p>
					) : (
						<DiscoveryRow items={publishers} viewMode={viewMode} />
					)}
				</>
			)}
		</DiscoveryShell>
	);
}
