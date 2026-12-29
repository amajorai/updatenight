import { UnlessHidden } from "@/src/components/card-feedback/card-feedback";
import { CatalogEntryCard } from "@/src/components/catalog-entry-card";
import { agentInstallOptions } from "@/src/lib/agents/registry";
import type { DiscoveryEntry } from "@/src/lib/catalog-entry";
import type { DirectoryTypeId } from "@/src/lib/directory";
import type { CardFeedbackSurface } from "@/src/lib/self-library";
import { InstallButton } from "./install-button";

/**
 * An agent in the directory: the card every tool has, and its install button
 * under it. Hiding the card hides the button too.
 */
export function AgentListCard({
	entry,
	feedback,
	showChanged = false,
}: {
	entry: DiscoveryEntry;
	/** Where the card is, when it takes "Not interested" and "More like this". */
	feedback?: CardFeedbackSurface;
	showChanged?: boolean;
}) {
	const options = agentInstallOptions(entry.slug);
	// In line with the name, which stands to the right of the logo.
	const install = options.length > 0 && (
		<div className="pt-2.5 pl-[50px]">
			<InstallButton name={entry.name} options={options} />
		</div>
	);
	return (
		<div className="flex min-w-0 flex-col">
			<CatalogEntryCard
				entry={entry}
				feedback={feedback}
				showChanged={showChanged}
			/>
			{feedback ? (
				<UnlessHidden target={{ id: entry._id, type: "entry" }}>
					{install}
				</UnlessHidden>
			) : (
				install
			)}
		</div>
	);
}

/** The card of an entry in a directory list: agents have one of their own. */
export function directoryCard(type: DirectoryTypeId) {
	return type === "agents" ? AgentListCard : CatalogEntryCard;
}
