"use client";

import { EmptyState } from "@updatenight/ui/components/empty";
import {
	type DiscoveryEntry,
	DiscoveryRow,
	DiscoveryShell,
} from "@/src/components/discovery";
import { PageHeader } from "@/src/components/page-header";
import {
	PUBLISHER_LIST_COPY,
	type PublisherKind,
	PublisherKindFilter,
} from "./publisher-kind-filter";

interface Props {
	kind: PublisherKind;
	publishers: DiscoveryEntry[];
}

export function PublishersClient({ kind, publishers }: Props) {
	const copy = PUBLISHER_LIST_COPY[kind];
	return (
		<DiscoveryShell storageKey="discovery">
			{({ viewMode }) => (
				<>
					<PageHeader
						className="mb-6 pt-8"
						subtitle={copy.subtitle}
						title="Publishers"
					/>
					<PublisherKindFilter active={kind} />

					{publishers.length === 0 ? (
						<EmptyState description={copy.empty} title={copy.emptyTitle} />
					) : (
						<DiscoveryRow items={publishers} viewMode={viewMode} />
					)}
				</>
			)}
		</DiscoveryShell>
	);
}
