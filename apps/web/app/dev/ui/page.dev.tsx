"use client";

import { EntryCard } from "@updatenight/ui/components/entry-card";
import { EntryCardSkeleton } from "@updatenight/ui/components/entry-card-skeleton";
import { Grid } from "@updatenight/ui/components/grid";
import { PricingBadge } from "@updatenight/ui/components/pricing-badge";
import { SaveButton } from "@updatenight/ui/components/save-button";
import { SearchBox } from "@updatenight/ui/components/search-box";
import { Tag } from "@updatenight/ui/components/tag";
import { UpgradeCard } from "@updatenight/ui/components/upgrade-card";

const MOCK_ENTRY = {
	_id: "mock-1",
	kind: "tool" as const,
	slug: "langchain",
	name: "LangChain",
	tagline: "A framework for building applications with large language models.",
	pricing: "open-source" as const,
	categories: ["agent-framework", "python", "typescript"],
	ogImage: undefined,
	screenshots: [],
	sponsored: false,
	featured: false,
};

function Section({
	title,
	children,
}: {
	title: string;
	children: React.ReactNode;
}) {
	return (
		<div className="mb-10">
			<h2 className="mb-4 font-medium text-foreground/40 text-xs uppercase tracking-wider">
				{title}
			</h2>
			<div className="flex flex-wrap gap-3">{children}</div>
		</div>
	);
}

function noop() {
	return;
}

export default function DevUIPage() {
	return (
		<div className="container mx-auto max-w-4xl px-4 py-8">
			<h1 className="mb-8 font-medium text-2xl text-foreground">
				UI Component Library
			</h1>

			<Section title="Tags">
				<Tag label="agent-framework" />
				<Tag label="typescript" />
				<Tag label="clickable" onClick={noop} />
			</Section>

			<Section title="Pricing badges">
				<PricingBadge pricing="free" />
				<PricingBadge pricing="freemium" />
				<PricingBadge pricing="paid" />
				<PricingBadge pricing="open-source" />
				<PricingBadge pricing="unknown" />
			</Section>

			<Section title="Save button">
				<SaveButton name="Decepticon" onToggle={noop} saved={false} />
				<SaveButton name="Decepticon" onToggle={noop} saved={true} />
				<SaveButton loading name="Decepticon" onToggle={noop} saved={false} />
			</Section>

			<Section title="Search box">
				<div className="w-full max-w-md">
					<SearchBox onSearch={noop} />
				</div>
			</Section>

			<Section title="Entry card">
				<Grid cols={3}>
					<EntryCard entry={MOCK_ENTRY} />
					<EntryCard
						entry={{
							...MOCK_ENTRY,
							_id: "mock-2",
							name: "Mastra",
							pricing: "open-source",
							sponsored: true,
						}}
					/>
					<EntryCardSkeleton />
				</Grid>
				<div className="flex w-full max-w-2xl flex-col gap-2">
					<EntryCard
						entry={{ ...MOCK_ENTRY, _id: "mock-3", featured: true }}
						layout="row"
						publisher={{ name: "LangChain Inc", verified: true }}
						sharedAt="2026-11-02T00:00:00.000Z"
					/>
					<EntryCard
						entry={{ ...MOCK_ENTRY, _id: "mock-4", pricing: "freemium" }}
						layout="compact"
					/>
					<EntryCardSkeleton layout="row" />
				</div>
			</Section>

			<Section title="Upgrade card">
				<UpgradeCard matchCount={47} onUpgrade={noop} resetTime="00:00" />
			</Section>
		</div>
	);
}
