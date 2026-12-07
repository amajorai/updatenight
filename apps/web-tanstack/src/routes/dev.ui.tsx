import {
	createFileRoute,
	lazyRouteComponent,
	notFound,
} from "@tanstack/react-router";

/*
 * Development only. import.meta.env.DEV is replaced with false in a
 * production build, so the kit and its mock cards are never bundled there
 * and the path answers like any unknown page.
 */
const DevUIKit = import.meta.env.DEV
	? lazyRouteComponent(() => import("@/components/dev/ui-kit"), "DevUIKit")
	: undefined;

export const Route = createFileRoute("/dev/ui")({
	beforeLoad: () => {
		if (!import.meta.env.DEV) {
			throw notFound();
		}
	},
	head: () => ({
		meta: [
			{ title: "UI kit" },
			{ name: "robots", content: "noindex, nofollow" },
		],
	}),
	component: DevUIKit,
});
