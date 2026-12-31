import { describe, expect, mock, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

const navigation = await import("next/navigation");
mock.module("next/navigation", () => ({
	...navigation,
	usePathname: () => "/",
	useSearchParams: () => new URLSearchParams(),
}));

const { CatalogCartProvider } = await import("./catalog-cart-provider");
const {
	EventsLoading,
	LaunchesLoading,
	ProjectsLoading,
	StacksLoading,
	TalentLoading,
} = await import("./community-loading");
const { DealsLoading } = await import("./deals/deals-loading");

const PAGES = [
	[LaunchesLoading, "Loading the launches", "Launches"],
	[StacksLoading, "Loading the stacks", "Stacks"],
	[EventsLoading, "Loading the challenges", "Challenges"],
	[ProjectsLoading, "Loading the projects", "Projects"],
	[TalentLoading, "Loading the people", "People"],
	[DealsLoading, "Loading the deals", "Deals"],
] as const;

describe("the loading state of a list", () => {
	for (const [Page, label, title] of PAGES) {
		test(`${label}: its heading, a labelled skeleton, its sample inert`, () => {
			const html = renderToStaticMarkup(
				<CatalogCartProvider>
					<Page />
				</CatalogCartProvider>
			);
			expect(html).toContain(`${title}</h1>`);
			expect(html).toContain(label);
			expect(html).toContain("min-h-svh");
			expect(html).toContain('aria-hidden="true" inert=""');
			expect(html).not.toContain("animate-");
			// The sample is never read or clicked, so it holds no links.
			expect(html.split('inert=""')[1]).not.toContain("<a ");
		});
	}
});
