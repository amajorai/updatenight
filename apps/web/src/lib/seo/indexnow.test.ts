import { describe, expect, test } from "bun:test";
import { indexNowKeyFile } from "./indexnow";

describe("IndexNow key file", () => {
	test("serves the key only while IndexNow is on and the key is valid", () => {
		expect(indexNowKeyFile({})).toBeNull();
		expect(indexNowKeyFile({ INDEXNOW_KEY: "abcd1234-key" })).toBeNull();
		expect(
			indexNowKeyFile({ INDEXNOW_ENABLED: "false", INDEXNOW_KEY: "abcd1234" })
		).toBeNull();
		expect(
			indexNowKeyFile({ INDEXNOW_ENABLED: "true", INDEXNOW_KEY: "<script>" })
		).toBeNull();
		expect(
			indexNowKeyFile({ INDEXNOW_ENABLED: "true", INDEXNOW_KEY: " abcd1234 " })
		).toBe("abcd1234");
	});
});
