import { describe, expect, it } from "bun:test";
import { proDiscordConfig, proDiscordRedirectUri } from "./config.ts";

const SETTINGS: Record<string, string> = {
	CORS_ORIGIN: "https://updatenight.example/",
	DISCORD_PRO_BOT_TOKEN: "bot-token",
	DISCORD_PRO_CLIENT_ID: "111111111111111111",
	DISCORD_PRO_CLIENT_SECRET: "s".repeat(32),
	DISCORD_PRO_ENABLED: "true",
	DISCORD_PRO_GUILD_ID: "222222222222222222",
	DISCORD_PRO_ROLE_ID: "333333333333333333",
};

describe("the switch of the Pro Discord group", () => {
	it("is on with every setting", () => {
		const config = proDiscordConfig(SETTINGS);
		expect(config?.guildId).toBe("222222222222222222");
		expect(config && proDiscordRedirectUri(config)).toBe(
			"https://updatenight.example/api/pro-discord/callback"
		);
	});

	it("is off without the switch or any one setting", () => {
		expect(proDiscordConfig({})).toBeNull();
		for (const name of Object.keys(SETTINGS)) {
			expect(proDiscordConfig({ ...SETTINGS, [name]: " " })).toBeNull();
		}
		for (const value of ["1", "TRUE", "yes", "false"]) {
			expect(
				proDiscordConfig({ ...SETTINGS, DISCORD_PRO_ENABLED: value })
			).toBeNull();
		}
	});

	it("is off with ids that are none, or the role every account has", () => {
		for (const id of ["general", "12", "222222222222222222"]) {
			expect(
				proDiscordConfig({ ...SETTINGS, DISCORD_PRO_ROLE_ID: id })
			).toBeNull();
		}
	});
});
