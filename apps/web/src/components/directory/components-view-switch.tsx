import { SlidingTabs } from "@/src/components/motion/sliding-tabs";
import { type ComponentsView, directoryHref } from "@/src/lib/directory";

/**
 * The switch of the Components type: its libraries, each with its own
 * gallery, or every component of every library in one list. Both are plain
 * links, so each view has its own address and keeps the search.
 */
export function ComponentsViewSwitch({
	category,
	q,
	view,
}: {
	category?: string;
	q?: string;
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
					href: directoryHref({ type: "components", category, q }),
				},
				{
					value: "all",
					label: "All components",
					href: directoryHref({ type: "components", view: "all", q }),
				},
			]}
		/>
	);
}
