import { SlidingTabs } from "@/src/components/motion/sliding-tabs";
import {
	type ComponentsView,
	type DirectorySort,
	directoryHref,
} from "@/src/lib/directory";

/**
 * The switch of the Components type: its libraries, each with its own
 * gallery, or every component of every library in one list. Both are plain
 * links, so each view has its own address and keeps the search, and the
 * order where the other view has it too.
 */
export function ComponentsViewSwitch({
	category,
	q,
	sort,
	view,
}: {
	category?: string;
	q?: string;
	sort?: DirectorySort;
	view: ComponentsView;
}) {
	return (
		<SlidingTabs
			active={view}
			label="Group components"
			tabs={[
				{
					value: "libraries",
					label: "By library",
					href: directoryHref({ type: "components", category, q, sort }),
				},
				{
					value: "all",
					label: "All components",
					href: directoryHref({ type: "components", view: "all", q, sort }),
				},
			]}
		/>
	);
}
