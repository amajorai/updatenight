import { afterAll, expect, mock, spyOn, test } from "bun:test";
import type { MessageSettings } from "@updatenight/types";
import { messageSettings, refreshMessageSettings } from "./message-state";

const old: MessageSettings = { allow: "everyone", blocked: [] };
const fresh: MessageSettings = {
	allow: "everyone",
	blocked: [
		{ id: "one", image: null, name: "Bob", since: "2026-12-01T00:00:00.000Z" },
	],
};
const request = spyOn(globalThis, "fetch");
afterAll(() => mock.restore());

test("the blocked people are read again after a block", async () => {
	messageSettings.set("me", old);
	request.mockResolvedValueOnce(Response.json(fresh));
	await refreshMessageSettings();
	expect(messageSettings.get("me")).toEqual(fresh);
});

test("an old list is not kept when that fails", async () => {
	messageSettings.set("me", old);
	request.mockResolvedValueOnce(new Response("{}", { status: 500 }));
	await refreshMessageSettings();
	expect(messageSettings.get("me")).toBeUndefined();
});
