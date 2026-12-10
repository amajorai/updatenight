import { describe, expect, it } from "bun:test";
import { PASSWORD_METHOD, signInMethodRows } from "./sign-in-methods";

describe("signInMethodRows", () => {
	it("offers a password and the registered providers to an email account", () => {
		expect(signInMethodRows([PASSWORD_METHOD], ["github", "google"])).toEqual([
			{ canDisconnect: false, connected: true, id: PASSWORD_METHOD },
			{ canDisconnect: false, connected: false, id: "github" },
			{ canDisconnect: false, connected: false, id: "google" },
		]);
	});

	it("never lets the only way in be disconnected", () => {
		const rows = signInMethodRows(["github"], ["github"]);
		expect(rows).toEqual([
			{ canDisconnect: false, connected: false, id: PASSWORD_METHOD },
			{ canDisconnect: false, connected: true, id: "github" },
		]);
	});

	it("lets a provider go once a second way in exists", () => {
		const rows = signInMethodRows(["github", PASSWORD_METHOD], ["github"]);
		expect(rows.find((row) => row.id === "github")?.canDisconnect).toBe(true);
	});

	it("keeps a connected provider the server no longer registers", () => {
		const rows = signInMethodRows(["google", "github"], ["github"]);
		expect(rows.map((row) => row.id)).toEqual([
			PASSWORD_METHOD,
			"github",
			"google",
		]);
		expect(rows.at(-1)).toEqual({
			canDisconnect: true,
			connected: true,
			id: "google",
		});
	});

	it("leaves out a provider that is neither registered nor connected", () => {
		expect(
			signInMethodRows([PASSWORD_METHOD], []).map((row) => row.id)
		).toEqual([PASSWORD_METHOD]);
	});
});
