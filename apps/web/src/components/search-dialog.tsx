"use client";

import { SearchDialog as SharedSearchDialog } from "@updatenight/ui/components/search-dialog";
import { useRouter } from "next/navigation";

/** Web binding of the shared search dialog: Next.js router. */
export function SearchDialog({
	onOpenChange,
	open,
}: {
	onOpenChange: (open: boolean) => void;
	open: boolean;
}) {
	const router = useRouter();
	return (
		<SharedSearchDialog
			onOpenChange={onOpenChange}
			onSearch={(query) =>
				router.push(`/search?q=${encodeURIComponent(query)}`)
			}
			open={open}
			placeholder="Search tools, skills, MCP servers, components..."
		/>
	);
}
