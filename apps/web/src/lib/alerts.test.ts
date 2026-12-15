import { describe, expect, it } from "bun:test";
import { applicationServerKey, readMyAlerts } from "./alerts";

const ALL_ON = { digest: true, follow: true, following: true, reply: true };
const TELEGRAM = {
	bot: "UpdateNightBot",
	linked: true,
	linkedName: "@ada",
	types: { ...ALL_ON, follow: false },
};
const PUSH = { devices: 2, publicKey: "BKey", types: ALL_ON };

describe("readMyAlerts", () => {
	it("reads both channels", () => {
		const value = {
			push: PUSH,
			telegram: TELEGRAM,
			types: ["reply", "follow"],
		};
		expect(readMyAlerts(value)).toEqual(value);
	});

	it("reads one channel and keeps known kinds only", () => {
		expect(
			readMyAlerts({ push: null, telegram: TELEGRAM, types: ["reply", "x"] })
		).toEqual({ push: null, telegram: TELEGRAM, types: ["reply"] });
	});

	it("refuses an answer in another shape", () => {
		expect(readMyAlerts(null)).toBeNull();
		expect(readMyAlerts({ push: null, telegram: null, types: [] })).toBeNull();
		expect(readMyAlerts({ push: PUSH, telegram: TELEGRAM })).toBeNull();
		expect(
			readMyAlerts({
				push: { ...PUSH, devices: -1 },
				telegram: null,
				types: [],
			})
		).toBeNull();
		expect(
			readMyAlerts({
				push: null,
				telegram: { ...TELEGRAM, types: { reply: true } },
				types: [],
			})
		).toBeNull();
		expect(
			readMyAlerts({
				push: null,
				telegram: { ...TELEGRAM, linkedName: 3 },
				types: [],
			})
		).toBeNull();
	});
});

describe("applicationServerKey", () => {
	it("decodes a base64url key", () => {
		expect([...applicationServerKey("AQID-_8")]).toEqual([1, 2, 3, 251, 255]);
		expect([...applicationServerKey("AQIDBA")]).toEqual([1, 2, 3, 4]);
	});
});
