import { beforeEach, describe, expect, it, mock } from "bun:test";
import { memoryModel } from "../../../test-fixtures/memory-model.ts";
import { typeChoice } from "./prefs.ts";

const settings = memoryModel([]);
mock.module("@updatenight/db", () => ({ AlertSettings: settings }));

const { saveTypeChoice } = await import("./type-store.ts");

const ALL_ON = typeChoice(undefined);
const choiceOf = (field: string) =>
	typeChoice(settings.rows[0]?.[field] as string[] | undefined);

beforeEach(() => {
	settings.rows.length = 0;
});

describe("saveTypeChoice", () => {
	it("keeps both changes of two devices at the same moment", async () => {
		await Promise.all([
			saveTypeChoice("ada", "telegramTypes", { reply: false }),
			saveTypeChoice("ada", "telegramTypes", { digest: false }),
		]);
		expect(settings.rows).toHaveLength(1);
		expect(choiceOf("telegramTypes")).toEqual({
			...ALL_ON,
			digest: false,
			reply: false,
		});

		await Promise.all([
			saveTypeChoice("ada", "telegramTypes", { reply: true }),
			saveTypeChoice("ada", "telegramTypes", { job: false }),
		]);
		expect(choiceOf("telegramTypes")).toEqual({
			...ALL_ON,
			digest: false,
			job: false,
		});
	});

	it("leaves the other channels and members alone", async () => {
		settings.rows.push({ _id: "1", userId: "bob" });
		await saveTypeChoice("ada", "pushTypes", { follow: false });
		expect(settings.rows[0]).toEqual({ _id: "1", userId: "bob" });
		const ada = settings.rows[1];
		expect(typeChoice(ada?.pushTypes as string[])).toEqual({
			...ALL_ON,
			follow: false,
		});
		expect(ada?.phoneTypes).toBeUndefined();
		expect(ada?.telegramTypes).toBeUndefined();
	});

	it("keeps every kind on when one is turned on that never was off", async () => {
		settings.rows.push({ _id: "1", userId: "ada" });
		await saveTypeChoice("ada", "phoneTypes", { reply: true });
		expect(choiceOf("phoneTypes")).toEqual(ALL_ON);
	});

	it("can turn every kind off and one on again", async () => {
		await saveTypeChoice("ada", "phoneTypes", {
			digest: false,
			follow: false,
			following: false,
			job: false,
			reaction: false,
			reply: false,
			request: false,
			topic: false,
		});
		expect(settings.rows[0]?.phoneTypes).toEqual([]);
		await saveTypeChoice("ada", "phoneTypes", { reply: true });
		expect(settings.rows[0]?.phoneTypes).toEqual(["reply"]);
	});

	it("goes on when another first save made the record", async () => {
		const { updateOne } = settings;
		const raced = Object.assign(new Error("duplicate"), { code: 11_000 });
		let first = true;
		settings.updateOne = (...input: Parameters<typeof updateOne>) => {
			if (first) {
				first = false;
				settings.rows.push({ _id: "1", userId: "ada" });
				return Promise.reject(raced);
			}
			return updateOne(...input);
		};
		await saveTypeChoice("ada", "pushTypes", { reply: false });
		settings.updateOne = updateOne;
		expect(choiceOf("pushTypes")).toEqual({ ...ALL_ON, reply: false });
	});
});
