import { useNavigate } from "@tanstack/react-router";
import { SearchDialog as SharedSearchDialog } from "@updatenight/ui/components/search-dialog";

/** TanStack binding of the shared search dialog: TanStack router. */
export function SearchDialog({
	onOpenChange,
	open,
}: {
	onOpenChange: (open: boolean) => void;
	open: boolean;
}) {
	const navigate = useNavigate();
	return (
		<SharedSearchDialog
			onOpenChange={onOpenChange}
			onSearch={(query) =>
				navigate({ to: "/search", search: { q: query, kind: undefined } })
			}
			open={open}
			placeholder="Search tools, skills, MCP servers..."
		/>
	);
}
