import { describe, expect, it } from "bun:test";
import {
	runForEachId,
	settleAll,
} from "@updatenight/ui/lib/admin/action-result";

const saved = () => Promise.resolve({ ok: true });
const refused = () =>
	Promise.resolve({ error: "Somebody changed this first.", ok: false });

describe("settleAll", () => {
	it("is saved only when every write was accepted", async () => {
		expect(await settleAll([saved, saved], "Not saved")).toEqual({ ok: true });
		expect(await settleAll([saved, refused], "Not saved")).toEqual({
			error: "Somebody changed this first.",
			ok: false,
		});
	});

	it("reports a write that throws, and one without a reason", async () => {
		expect(
			await settleAll([() => Promise.reject(new Error("Lost"))], "Not saved")
		).toEqual({ error: "Lost", ok: false });
		expect(
			await settleAll([() => Promise.resolve({ ok: false })], "Not saved")
		).toEqual({ error: "Not saved", ok: false });
	});

	it("still runs every write when one is refused", async () => {
		const sent: string[] = [];
		const result = await runForEachId(
			["a", "b", "c"],
			(id) => {
				sent.push(id);
				return id === "a" ? refused() : saved();
			},
			"Not saved"
		);
		expect(result.ok).toBe(false);
		expect(sent).toEqual(["a", "b", "c"]);
	});
});
