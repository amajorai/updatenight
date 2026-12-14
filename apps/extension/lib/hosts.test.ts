import { describe, expect, it } from "bun:test";
import { DEFAULT_API_URL, DEFAULT_WEB_URL, hostPermission, originOf, resolveHosts } from "./hosts";

describe("extension hosts", () => {
	it("uses production when nothing is set", () => {
		expect(resolveHosts({})).toEqual({ webUrl: DEFAULT_WEB_URL, apiUrl: DEFAULT_API_URL });
		expect(DEFAULT_WEB_URL).toBe("https://updatenight.com");
		expect(DEFAULT_API_URL).toBe("https://api.updatenight.com");
	});

	it("keeps only the origin of a configured address", () => {
		expect(
			resolveHosts({ WXT_WEB_URL: " https://staging.example.com/app/ ", WXT_API_URL: "https://api.example.com:8443/x" })
		).toEqual({ webUrl: "https://staging.example.com", apiUrl: "https://api.example.com:8443" });
	});

	it("allows plain http only for this computer", () => {
		expect(originOf("http://127.0.0.1:3000", DEFAULT_WEB_URL, "WXT_WEB_URL")).toBe("http://127.0.0.1:3000");
		expect(originOf("http://localhost:4000", DEFAULT_WEB_URL, "WXT_WEB_URL")).toBe("http://localhost:4000");
		expect(() => originOf("http://example.com", DEFAULT_WEB_URL, "WXT_WEB_URL")).toThrow("https");
		expect(() => originOf("not a url", DEFAULT_WEB_URL, "WXT_API_URL")).toThrow("WXT_API_URL");
	});

	it("builds a host permission without the port", () => {
		expect(hostPermission("https://api.updatenight.com")).toBe("https://api.updatenight.com/*");
		expect(hostPermission("http://127.0.0.1:3000")).toBe("http://127.0.0.1/*");
	});
});
