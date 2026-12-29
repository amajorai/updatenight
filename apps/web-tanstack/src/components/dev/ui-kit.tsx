import { EntryCard } from "@updatenight/ui/components/entry-card";
import { EntryCardSkeleton } from "@updatenight/ui/components/entry-card-skeleton";
import { Grid } from "@updatenight/ui/components/grid";
import { PricingBadge } from "@updatenight/ui/components/pricing-badge";
import { SaveButton } from "@updatenight/ui/components/save-button";
import { SearchBox } from "@updatenight/ui/components/search-box";
import { Tag } from "@updatenight/ui/components/tag";
import { UpgradeCard } from "@updatenight/ui/components/upgrade-card";

/*
 * Development only UI kit with mock cards. Imported by routes/dev.ui.tsx only
 * when import.meta.env.DEV is true, so a production build leaves it out.
 */

const MOCK_ENTRY = {
	_id: "mock-1",
	kind: "tool" as const,
	slug: "langchain",
	name: "LangChain",
	tagline: "A framework for building applications with large language models.",
	pricing: "open-source" as const,
	categories: ["agent-framework", "python", "typescript"],
	ogImage: undefined,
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

export function DevUIKit() {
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

			<div className="mb-10">
				<h2 className="mb-4 font-medium text-foreground/40 text-xs uppercase tracking-wider">
					Entry card
				</h2>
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
			</div>

			<div className="mb-10">
				<h2 className="mb-4 font-medium text-foreground/40 text-xs uppercase tracking-wider">
					Upgrade card
				</h2>
				<UpgradeCard matchCount={47} onUpgrade={noop} resetTime="00:00" />
			</div>
		</div>
	);
}
