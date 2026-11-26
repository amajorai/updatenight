import { beforeEach, expect, mock, test } from "bun:test";

interface EntryRow {
	_id: string;
	kind: string;
	slug: string;
	status: "draft" | "published";
}

interface FileBundleRow {
	entryId: string;
	files: Array<{ content: string; path: string }>;
	integrationPlan?: string;
}

let entryRow: EntryRow | null = {
	_id: "entry-1",
	kind: "component",
	slug: "shadcn-ui-button",
	status: "published",
};
let fileBundle: FileBundleRow | null = {
	entryId: "entry-1",
	files: [{ path: "src/components/ui/button.tsx", content: "export {}" }],
	integrationPlan: "Install the required UI dependencies first.",
};

const entryFindOne = mock((query: Record<string, unknown>) => ({
	select: (_projection: string) => ({
		lean: async () =>
			entryRow !== null &&
			entryRow.kind === query.kind &&
			entryRow.slug === query.slug &&
			entryRow.status === query.status
				? entryRow
				: null,
	}),
}));
const fileBundleFindOne = mock((query: Record<string, unknown>) => ({
	select: (_projection: string) => ({
		lean: async () =>
			fileBundle?.entryId === query.entryId ? fileBundle : null,
	}),
}));

mock.module("@updatenight/db", () => ({
	Entry: { findOne: entryFindOne },
	EntryFileBundle: { findOne: fileBundleFindOne },
}));

const { entries } = await import("./entries.ts");

beforeEach(() => {
	entryRow = {
		_id: "entry-1",
		kind: "component",
		slug: "shadcn-ui-button",
		status: "published",
	};
	fileBundle = {
		entryId: "entry-1",
		files: [{ path: "src/components/ui/button.tsx", content: "export {}" }],
		integrationPlan: "Install the required UI dependencies first.",
	};
	entryFindOne.mockClear();
	fileBundleFindOne.mockClear();
});

test("entry files return only the bundle for a published entry", async () => {
	const response = await entries.request("/component/shadcn-ui-button/files");

	expect(response.status).toBe(200);
	expect(entryFindOne).toHaveBeenCalledWith({
		kind: "component",
		slug: "shadcn-ui-button",
		status: "published",
	});
	expect(fileBundleFindOne).toHaveBeenCalledWith({ entryId: "entry-1" });
	expect(await response.json()).toEqual({
		files: [{ path: "src/components/ui/button.tsx", content: "export {}" }],
		integrationPlan: "Install the required UI dependencies first.",
	});
});

test("entry files do not expose draft bundles", async () => {
	if (entryRow) {
		entryRow.status = "draft";
	}
	const response = await entries.request("/component/shadcn-ui-button/files");

	expect(response.status).toBe(404);
	expect(fileBundleFindOne).not.toHaveBeenCalled();
});

test("entry files report when a published entry has no bundle", async () => {
	fileBundle = null;
	const response = await entries.request("/component/shadcn-ui-button/files");

	expect(response.status).toBe(404);
	expect(await response.json()).toEqual({ error: "No installable files" });
});
