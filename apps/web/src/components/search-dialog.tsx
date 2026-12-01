"use client";

import { SearchDialog as SharedSearchDialog } from "@updatenight/ui/components/search-dialog";
import { useRouter } from "next/navigation";
import { useOnline } from "@/src/lib/offline/use-online";
import { OfflineSearchResults } from "./offline/offline-catalog";

/**
 * Web binding of the shared search dialog: Next.js router, and while offline
 * results from the catalog copy on this device.
 */
export function SearchDialog({
	onOpenChange,
	open,
}: {
	onOpenChange: (open: boolean) => void;
	open: boolean;
}) {
	const router = useRouter();
	const online = useOnline();
	return (
		<SharedSearchDialog
			onOpenChange={onOpenChange}
			onSearch={(query) => {
				const href = `/search?q=${encodeURIComponent(query)}`;
				if (online) {
					router.push(href);
				} else {
					// A full page load: the worker answers it from what is saved.
					window.location.assign(href);
				}
			}}
			open={open}
			placeholder="Search tools, skills, MCP servers, components..."
			renderResults={(query) =>
				!online &&
				query.trim() !== "" && (
					<OfflineSearchResults
						className="max-h-[50vh] overflow-y-auto px-2 pt-3 pb-1"
						limit={6}
						onNavigate={() => onOpenChange(false)}
						query={query}
						withNews={false}
					/>
				)
			}
		/>
	);
}
