import { expect, test } from "bun:test";
import { keptSwitch } from "./kept-switch";

function world() {
	const state = { answer: true as boolean | null, asked: 0, time: 0 };
	const isOn = keptSwitch(
		() => {
			state.asked += 1;
			return Promise.resolve(state.answer);
		},
		() => state.time
	);
	return { isOn, state };
}

test("an answer is kept for a minute", async () => {
	const { isOn, state } = world();
	expect(await isOn()).toBe(true);
	state.answer = false;
	state.time = 59_000;
	expect(await isOn()).toBe(true);
	expect(state.asked).toBe(1);
	state.time = 60_000;
	expect(await isOn()).toBe(false);
});

test("one failed read does not switch it off", async () => {
	const { isOn, state } = world();
	await isOn();
	state.answer = null;
	state.time = 60_000;
	expect(await isOn()).toBe(true);
});

test("a first read that failed is asked again soon", async () => {
	const { isOn, state } = world();
	state.answer = null;
	expect(await isOn()).toBe(false);
	state.answer = true;
	expect(await isOn()).toBe(false);
	state.time = 5000;
	expect(await isOn()).toBe(true);
});
