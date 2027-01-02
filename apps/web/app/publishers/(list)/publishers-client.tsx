"use client";

import { EmptyState } from "@updatenight/ui/components/empty";
import {
	type DiscoveryEntry,
	DiscoveryRow,
	DiscoveryShell,
} from "@/src/components/discovery";
import { ListPlace } from "@/src/components/list-place";
import { TabSlide } from "@/src/components/motion/tab-slide";
import { PageHeader } from "@/src/components/page-header";
import { PublishersSample } from "@/src/components/route-loading";
import { listRowPlace } from "@/src/lib/list-memory";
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
				<div data-swipe-tabs="">
					<PageHeader className="mb-6" title="Publishers" />
					<PublisherKindFilter active={kind} />
					<ListPlace key={kind} />

					<TabSlide name="publishers" peek={<PublishersSample />} value={kind}>
						{publishers.length === 0 ? (
							<EmptyState description={copy.empty} title={copy.emptyTitle} />
						) : (
							<DiscoveryRow
								items={publishers}
								key={kind}
								place={listRowPlace}
								viewMode={viewMode}
							/>
						)}
					</TabSlide>
				</div>
			)}
		</DiscoveryShell>
	);
}
