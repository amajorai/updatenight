import { describe, expect, it } from "bun:test";
import {
	ACTION_RESULT_PART,
	actionResultParts,
	cardState,
	EXPIRED_LINE,
	isActionResultMessage,
	isWaitingForApproval,
	PENDING_ACTION_PART,
	PENDING_ACTION_TOOL,
	parseActionResult,
	parseAgentSettings,
	parsePendingAction,
	parseSettledStore,
	parseUndoResult,
	putSettled,
	resultMessageText,
	type SettledAction,
	settledLine,
	settleFromResult,
	shouldTellModel,
	withPendingActionParts,
} from "./agent-actions";
import { groupActivity, parseActivityPage } from "./agent-activity";

const NOW = Date.parse("2026-12-10T05:00:00.000Z");

const raw = {
	actionId: "act_1",
	kind: "update",
	title: "Change your display name",
	changes: [{ label: "Display name", before: "Jia", after: "Jia Wei" }],
	undo: true,
	expiresAt: "2026-12-10T05:10:00.000Z",
};

const action = parsePendingAction(raw);
if (!action) {
	throw new Error("fixture must parse");
}

function message(id: string, parts: unknown[], metadata?: unknown) {
	return { id, role: "assistant", parts, metadata };
}

describe("parsePendingAction", () => {
	it("reads a real-shaped part", () => {
		expect(action).toEqual({
			actionId: "act_1",
			changes: [{ label: "Display name", before: "Jia", after: "Jia Wei" }],
			expiresAt: "2026-12-10T05:10:00.000Z",
			kind: "update",
			title: "Change your display name",
			undo: true,
		});
	});

	it("rejects unknown kinds and missing ids or titles", () => {
		expect(parsePendingAction({ ...raw, kind: "email" })).toBeNull();
		expect(parsePendingAction({ ...raw, actionId: " " })).toBeNull();
		expect(parsePendingAction({ ...raw, title: undefined })).toBeNull();
		expect(parsePendingAction(null)).toBeNull();
		expect(parsePendingAction([raw])).toBeNull();
	});

	it("drops broken change rows and keeps an omitted before", () => {
		const parsed = parsePendingAction({
			...raw,
			changes: [{ label: "Title", after: "Hello" }, { label: "No after" }, 4],
		});
		expect(parsed?.changes).toEqual([{ label: "Title", after: "Hello" }]);
	});

	it("treats a missing or bad expiry as none and undo as false unless true", () => {
		const parsed = parsePendingAction({
			...raw,
			expiresAt: "soon",
			undo: "yes",
		});
		expect(parsed?.expiresAt).toBeNull();
		expect(parsed?.undo).toBe(false);
	});
});

describe("parseActionResult", () => {
	it("reads each status", () => {
		for (const status of ["done", "cancelled", "expired", "used"]) {
			expect(parseActionResult({ status, summary: "x" })?.status).toBe(
				status as never
			);
		}
	});

	it("rejects unknown statuses", () => {
		expect(parseActionResult({ status: "ok" })).toBeNull();
		expect(parseActionResult("done")).toBeNull();
	});

	it("keeps the undo id and defaults the summary", () => {
		expect(parseActionResult({ status: "done", undoId: "u1" })).toEqual({
			status: "done",
			summary: "",
			undoId: "u1",
		});
	});
});

describe("settled state", () => {
	it("is pending before expiry and with nothing settled", () => {
		expect(cardState(action, undefined, NOW)).toEqual({ phase: "pending" });
	});

	it("settles as expired once the expiry passes", () => {
		const state = cardState(action, undefined, Date.parse(raw.expiresAt));
		expect(state.phase).toBe("settled");
		if (state.phase === "settled") {
			expect(settledLine(state.settled, action)).toEqual({
				text: EXPIRED_LINE,
				tone: "expired",
			});
		}
	});

	it("never expires without an expiry", () => {
		const forever = { ...action, expiresAt: null };
		expect(cardState(forever, undefined, NOW * 2).phase).toBe("pending");
	});

	it("prefers what was settled over the clock", () => {
		const settled = settleFromResult({ status: "cancelled", summary: "" }, NOW);
		expect(cardState(action, settled, NOW * 2)).toEqual({
			phase: "settled",
			settled,
		});
	});

	it("done shows the summary and offers undo", () => {
		const settled = settleFromResult(
			{ status: "done", summary: "Display name changed", undoId: "u1" },
			NOW
		);
		expect(settled.at).toBe(new Date(NOW).toISOString());
		expect(settledLine(settled, action)).toEqual({
			text: "Display name changed",
			tone: "done",
			undoId: "u1",
		});
	});

	it("done without a summary or undo says Done", () => {
		const settled = settleFromResult({ status: "done", summary: "" }, NOW);
		expect(settledLine(settled, action)).toEqual({
			text: "Done",
			tone: "done",
		});
	});

	it("cancelled says Cancelled", () => {
		const settled = settleFromResult({ status: "cancelled", summary: "" }, NOW);
		expect(settledLine(settled, action)).toEqual({
			text: "Cancelled",
			tone: "cancelled",
		});
	});

	it("expired and used both say the request expired, with no undo", () => {
		for (const status of ["expired", "used"] as const) {
			const settled = settleFromResult(
				{ status, summary: "whatever", undoId: "u1" },
				NOW
			);
			expect(settled.undoId).toBeUndefined();
			expect(settledLine(settled, action)).toEqual({
				text: EXPIRED_LINE,
				tone: "expired",
			});
		}
	});

	it("undone names what was undone", () => {
		const settled: SettledAction = {
			at: new Date(NOW).toISOString(),
			status: "undone",
			summary: "Display name changed",
		};
		expect(settledLine(settled, action)).toEqual({
			text: "Display name changed. Undone",
			tone: "undone",
		});
		expect(settledLine({ ...settled, summary: "" }, action).text).toBe(
			"Change your display name. Undone"
		);
	});
});

describe("telling the model", () => {
	it("only for done and cancelled", () => {
		expect(shouldTellModel({ status: "done", summary: "" })).toBe(true);
		expect(shouldTellModel({ status: "cancelled", summary: "" })).toBe(true);
		expect(shouldTellModel({ status: "expired", summary: "" })).toBe(false);
		expect(shouldTellModel({ status: "used", summary: "" })).toBe(false);
	});

	it("words the result", () => {
		expect(
			resultMessageText(action, { status: "done", summary: "Name changed." })
		).toBe('I approved "Change your display name". Name changed.');
		expect(
			resultMessageText(action, { status: "cancelled", summary: "" })
		).toBe('I cancelled "Change your display name".');
	});

	it("sends the result as text plus a data-action-result part", () => {
		const parts = actionResultParts(action, {
			status: "done",
			summary: "Name changed.",
			undoId: "u1",
		});
		expect(parts).toEqual([
			{
				type: "text",
				text: 'I approved "Change your display name". Name changed.',
			},
			{
				type: ACTION_RESULT_PART,
				data: { actionId: "act_1", status: "done", summary: "Name changed." },
			},
		]);
		expect(
			actionResultParts(action, { status: "cancelled", summary: "" })[1]
		).toEqual({
			type: "data-action-result",
			data: { actionId: "act_1", status: "cancelled" },
		});
	});

	it("spots the messages it sent back", () => {
		expect(
			isActionResultMessage({
				parts: actionResultParts(action, { status: "cancelled", summary: "" }),
			})
		).toBe(true);
		expect(
			isActionResultMessage({ parts: [{ type: "text", text: "hi" }] })
		).toBe(false);
	});

	it("reads the undo answer", () => {
		expect(
			parseUndoResult({ status: "undone", summary: " Name restored. " })
		).toEqual({ status: "undone", summary: "Name restored." });
		expect(parseUndoResult({ status: "used" })).toEqual({
			status: "used",
			summary: "",
		});
		expect(parseUndoResult({ status: "done" })).toBeNull();
	});
});

describe("settled store", () => {
	const settled = (at: number): SettledAction => ({
		at: new Date(at).toISOString(),
		status: "done",
		summary: "ok",
	});

	it("round-trips and ignores junk", () => {
		const store = putSettled({}, "a", settled(NOW), NOW);
		expect(parseSettledStore(JSON.stringify(store))).toEqual(store);
		expect(parseSettledStore("not json")).toEqual({});
		expect(parseSettledStore(null)).toEqual({});
		expect(
			parseSettledStore(JSON.stringify({ a: { status: "nope", at: NOW } }))
		).toEqual({});
	});

	it("drops entries older than two weeks", () => {
		const old = NOW - 15 * 24 * 60 * 60 * 1000;
		const store = putSettled({ old: settled(old) }, "new", settled(NOW), NOW);
		expect(Object.keys(store)).toEqual(["new"]);
	});

	it("keeps at most 200, newest first", () => {
		let store = {};
		for (let i = 0; i < 205; i++) {
			store = putSettled(store, `a${i}`, settled(NOW - i * 1000), NOW);
		}
		const keys = Object.keys(store);
		expect(keys).toHaveLength(200);
		expect(keys[0]).toBe("a0");
		expect(keys).not.toContain("a204");
	});
});

describe("withPendingActionParts", () => {
	it("turns data parts into tool parts and drops unreadable ones", () => {
		const text = { type: "text", text: "Here is the change." };
		const messages = [
			message("m1", [
				text,
				{ type: PENDING_ACTION_PART, data: raw },
				{ type: PENDING_ACTION_PART, data: { nope: true } },
			]),
		];
		const [out] = withPendingActionParts(messages);
		expect(out?.parts).toEqual([
			text,
			{
				type: PENDING_ACTION_TOOL,
				toolCallId: "pending-action-act_1",
				state: "output-available",
				input: {},
				output: action,
			},
		]);
	});

	it("keeps the same array and messages when nothing changes", () => {
		const plain = message("m1", [{ type: "text", text: "hi" }]);
		const messages = [plain];
		expect(withPendingActionParts(messages)).toBe(messages);
		const mixed = [
			plain,
			message("m2", [{ type: PENDING_ACTION_PART, data: raw }]),
		];
		const out = withPendingActionParts(mixed);
		expect(out).not.toBe(mixed);
		expect(out[0]).toBe(plain);
	});
});

describe("isWaitingForApproval", () => {
	const messages = [message("m1", [{ type: PENDING_ACTION_PART, data: raw }])];

	it("is true while a card is pending", () => {
		expect(isWaitingForApproval(messages, {}, NOW)).toBe(true);
	});

	it("is false once settled or expired", () => {
		const settled = settleFromResult({ status: "done", summary: "" }, NOW);
		expect(isWaitingForApproval(messages, { act_1: settled }, NOW)).toBe(false);
		expect(
			isWaitingForApproval(messages, {}, Date.parse(raw.expiresAt) + 1)
		).toBe(false);
		expect(isWaitingForApproval([], {}, NOW)).toBe(false);
	});
});

describe("activity", () => {
	const item = {
		id: "a1",
		kind: "create",
		summary: "Posted an update",
		createdAt: "2026-12-10T04:00:00.000Z",
		undo: true,
	};

	it("reads an array or a page with a cursor", () => {
		expect(parseActivityPage([item]).items).toHaveLength(1);
		const page = parseActivityPage({ items: [item], nextCursor: "c2" });
		expect(page.nextCursor).toBe("c2");
		expect(page.items[0]).toEqual({
			createdAt: "2026-12-10T04:00:00.000Z",
			id: "a1",
			kind: "create",
			summary: "Posted an update",
			undo: true,
			undone: false,
		});
		expect(parseActivityPage({ items: [] }).nextCursor).toBeNull();
	});

	it("reads the server's own row shape", () => {
		const page = parseActivityPage({
			items: [
				{
					id: "a2",
					kind: "update",
					sentence: "Changed your display name",
					createdAt: "2026-12-10T04:10:00.000Z",
					canUndo: true,
					undoneAt: null,
				},
			],
			nextCursor: null,
		});
		expect(page.items[0]).toEqual({
			createdAt: "2026-12-10T04:10:00.000Z",
			id: "a2",
			kind: "update",
			summary: "Changed your display name",
			undo: true,
			undone: false,
		});
		expect(parseActivityPage(null)).toEqual({ items: [], nextCursor: null });
	});

	it("drops rows missing an id, summary or date", () => {
		const page = parseActivityPage([
			{ ...item, id: "" },
			{ ...item, createdAt: "x" },
		]);
		expect(page.items).toEqual([]);
	});

	it("groups into Today and Earlier, newest first", () => {
		const { items } = parseActivityPage([
			{ ...item, id: "old", createdAt: "2026-12-01T04:00:00.000Z" },
			item,
			{ ...item, id: "later", createdAt: "2026-12-10T04:30:00.000Z" },
		]);
		const groups = groupActivity(items, NOW, "Asia/Singapore");
		expect(groups.map((group) => group.label)).toEqual(["Today", "Earlier"]);
		expect(groups[0]?.items.map((row) => row.id)).toEqual(["later", "a1"]);
		expect(groups[1]?.items.map((row) => row.id)).toEqual(["old"]);
		expect(groupActivity([], NOW, "Asia/Singapore")).toEqual([]);
	});
});

describe("parseAgentSettings", () => {
	it("asks unless told not to", () => {
		expect(parseAgentSettings({ askBeforeWrites: false }).askBeforeWrites).toBe(
			false
		);
		expect(parseAgentSettings({ askBeforeWrites: true }).askBeforeWrites).toBe(
			true
		);
		expect(parseAgentSettings(null).askBeforeWrites).toBe(true);
	});
});
