import { describe, expect, test } from "bun:test";
import { waitForBusyHosts } from "./busy-hosts.ts";
import type { PictureCheck } from "./picture-check.ts";

const BUSY: PictureCheck = { busy: true, reason: "HTTP 429", state: "unsure" };
const DEAD: PictureCheck = { reason: "HTTP 404", state: "dead" };
const at = (name: string) => `https://pictures.example.com/${name}.png`;

/** A host that refuses the first `refusals` requests. */
function setup(refusals: number, busy = BUSY) {
	const asked: string[] = [];
	const waits: number[] = [];
	let left = refusals;
	const check = waitForBusyHosts(
		(url) => {
			asked.push(url);
			left -= 1;
			return Promise.resolve(left >= 0 ? busy : DEAD);
		},
		(ms) => {
			waits.push(ms);
			return Promise.resolve();
		}
	);
	return { asked, check, waits };
}

describe("waitForBusyHosts", () => {
	test("asks again after a wait and answers what the picture is", async () => {
		const { asked, check, waits } = setup(2);
		expect(await check(at("a"))).toEqual(DEAD);
		expect(asked).toHaveLength(3);
		expect(waits).toEqual([5000, 15_000]);
	});

	test("checks of one host wait together", async () => {
		const { asked, check, waits } = setup(3);
		expect(
			await Promise.all([check(at("a")), check(at("b")), check(at("c"))])
		).toEqual([DEAD, DEAD, DEAD]);
		expect(asked).toHaveLength(6);
		expect(waits).toEqual([5000]);
	});

	test("waits as long as the host asks for, up to two minutes", async () => {
		const asks = async (waitMs: number) => {
			const { check, waits } = setup(1, { ...BUSY, waitMs });
			await check(at("a"));
			return waits;
		};
		expect(await asks(40_000)).toEqual([40_000]);
		expect(await asks(3_600_000)).toEqual([120_000]);
	});

	test("a host that goes on refusing is waited for once, not per address", async () => {
		const { asked, check, waits } = setup(7);
		expect(await check(at("a"))).toEqual(BUSY);
		expect(waits).toHaveLength(5);
		expect(await check(at("b"))).toEqual(BUSY);
		expect(waits).toHaveLength(5);
		expect(await check(at("b"))).toEqual(DEAD);
		expect(asked).toHaveLength(8);
	});

	test("another answer that is not sure is not asked for again", async () => {
		const { asked, check, waits } = setup(1, {
			reason: "HTTP 503",
			state: "unsure",
		});
		expect((await check(at("a"))).reason).toBe("HTTP 503");
		expect(asked).toHaveLength(1);
		expect(waits).toEqual([]);
	});
});
