import { ErrorState } from "./error-state";
import { PageHeader } from "./page-header";
import { PageShell, type PageShellWidth } from "./page-shell";

/** Full page error for a listing or detail page whose API call failed. */
export function ListingError({
	subtitle,
	title,
	width = "default",
}: {
	subtitle?: string;
	title: string;
	width?: PageShellWidth;
}) {
	return (
		<PageShell width={width}>
			<PageHeader className="mb-8" subtitle={subtitle} title={title} />
			<ErrorState description="We could not load this list right now. The problem is on our side. Try again in a moment." />
		</PageShell>
	);
}
