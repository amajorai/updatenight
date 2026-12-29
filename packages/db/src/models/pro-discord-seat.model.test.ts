import { describe, expect, it } from "bun:test";
import { ProDiscordSeat } from "./pro-discord-seat.model";

const indexes = ProDiscordSeat.schema.indexes();
const indexOn = (keys: Record<string, number>) =>
	indexes.find(([found]) => JSON.stringify(found) === JSON.stringify(keys));

describe("places in the Pro Discord group", () => {
	it("keeps one place per member", () => {
		expect(indexOn({ userId: 1 })?.[1]).toMatchObject({ unique: true });
	});

	it("lets one Discord account serve one member, and members without one be", () => {
		expect(indexOn({ discordUserId: 1 })?.[1]).toMatchObject({
			partialFilterExpression: { discordUserId: { $type: "string" } },
			unique: true,
		});
	});

	it("indexes what the job looks for", () => {
		expect(indexOn({ nextCheckAt: 1 })).toBeDefined();
	});
});
