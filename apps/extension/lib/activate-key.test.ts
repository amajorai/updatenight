import { describe, expect, it, mock } from "bun:test";
import { activates } from "./activate-key";

const card = { name: "card" };
const press = (key: string, target: unknown = card) => ({ key, target, currentTarget: card, preventDefault: mock(() => undefined) });

describe("keys on a card that acts as a button", () => {
	it("opens with Enter and Space, and Space does not scroll", () => {
		const space = press(" ");
		expect(activates(press("Enter"))).toBe(true);
		expect(activates(space)).toBe(true);
		expect(space.preventDefault).toHaveBeenCalledTimes(1);
	});

	it("leaves other keys, and keys on a button inside, alone", () => {
		const inside = press("Enter", { name: "save button" });
		expect(activates(press("a"))).toBe(false);
		expect(activates(inside)).toBe(false);
		expect(inside.preventDefault).not.toHaveBeenCalled();
	});
});
