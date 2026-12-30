import { afterEach, describe, expect, mock, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

let search = "";
// Another test may have replaced next/navigation with only what it needs.
const navigation = await import("next/navigation");
mock.module("next/navigation", () => ({
	...navigation,
	usePathname: () => "/people/ana",
	useRouter: () => ({ refresh: () => undefined, replace: () => undefined }),
	useSearchParams: () => new URLSearchParams(search),
}));

// What each sheet hands to the modal it is drawn with.
const given: { backStep?: boolean; open?: boolean }[] = [];
const credenza = await import("@updatenight/ui/components/credenza");
const RealCredenza = credenza.Credenza;
mock.module("@updatenight/ui/components/credenza", () => ({
	...credenza,
	Credenza: (props: Parameters<typeof RealCredenza>[0]) => {
		given.push({ backStep: props.backStep, open: props.open });
		return <RealCredenza {...props} />;
	},
}));

const { ProjectDomain } = await import("./project-domain");
const { PersonSheets } = await import("./person/person-sheets");

afterEach(() => {
	given.length = 0;
	search = "";
});

/**
 * A sheet in the address (`?sheet=`) has a history entry of its own. With the
 * drawer's Back step on top of it, closing the drawer cleared the address of
 * the wrong entry, and the next Back opened the sheet again.
 */
describe("sheets that live in the address add no second Back step", () => {
	test("the domain sheet of a project", () => {
		search = "sheet=domain";
		renderToStaticMarkup(<ProjectDomain projectId="p1" verified={false} />);
		expect(given).toContainEqual({ backStep: false, open: true });
	});

	test("the sheets of your own profile page", () => {
		search = "sheet=edit";
		renderToStaticMarkup(
			<PersonSheets defaultHandle="ana" defaultName="Ana" profile={null} />
		);
		expect(given).toEqual([
			{ backStep: false, open: true },
			{ backStep: false, open: false },
		]);
	});
});
