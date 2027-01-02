// The world map (/map) as people use it on the real site: where it opens, its
// pins with a finger and with the keyboard, choosing and leaving a place in
// Edit profile, a crowd in one place, and nobody at all.

import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { it } from "node:test";
import { pickedValue, pickOption, valueInput } from "./pick.mjs";
import { API, mongo, WEB } from "./real-site.stack.mjs";

const TIME = { timeout: 180_000 };
/** The smallest box a finger hits without care, in pixels. */
const FINGER = 44;
/** A pin with its ring on a desktop, in pixels. */
const PIN = 32;
/** One person more than this at a place is counted, not named. */
const NAMED = 30;
/** Made-up people for the crowded map: how many at which place. */
const CROWD = {
	"br-sao-paulo": 1,
	"de-berlin": 3,
	"fr-paris": 2,
	"gb-london": 2,
	ke: 1,
	sg: NAMED + 5,
	"us-new-york": 4,
};

const mapOf = (page) =>
	page.getByRole("region", { name: "Map of the places with builders" });
const pinsOf = (page) => mapOf(page).getByRole("button");
const titled = (page, name) => page.getByRole("heading", { exact: true, name });

/** Runs in the page: where each pin is, and whether a finger's edge hits it. */
function measure(region, reach) {
	const box = region.getBoundingClientRect();
	const edges = [
		[-reach, 0],
		[reach, 0],
		[0, -reach],
		[0, reach],
	];
	return {
		pins: [...region.querySelectorAll("button")].map((pin) => {
			const at = pin.getBoundingClientRect();
			const x = at.left + at.width / 2;
			const y = at.top + at.height / 2;
			return {
				hit: edges.every(([dx, dy]) =>
					pin.contains(document.elementFromPoint(x + dx, y + dy))
				),
				name: pin.getAttribute("aria-label"),
				seen: at.left >= box.left && at.right <= box.right,
				x,
				y,
			};
		}),
		sideways: region.scrollWidth - region.clientWidth,
	};
}

/** Pairs of pins that are nearer to each other than `room` pixels. */
function tooNear(pins, room) {
	return pins.flatMap((one, at) =>
		pins
			.slice(at + 1)
			.filter(
				(other) => Math.hypot(one.x - other.x, one.y - other.y) < room - 0.5
			)
			.map((other) => `${one.name} and ${other.name}`)
	);
}

/**
 * Cy is in no place of the page, and not in the answer it is made from. Only
 * the names in the list count: the account menu names Cy too, to Cy alone.
 */
async function notOnMap(page, why) {
	const answer = await (await fetch(`${API}/api/community/map`)).text();
	assert.ok(answer.includes('"ada"'), "the map's answer is empty");
	assert.ok(!answer.includes("cy-new"), why);
	const names = page.getByRole("listitem").getByRole("link");
	assert.ok(await names.filter({ hasText: "Ada Lantern" }).count());
	assert.equal(await names.filter({ hasText: "Cy Newcomer" }).count(), 0, why);
}

function addCrowd() {
	mongo(`
		let at = 0;
		for (const [mapPlace, many] of Object.entries(${JSON.stringify(CROWD)})) {
			for (let n = 0; n < many; n += 1) {
				at += 1;
				const handle = "crowd-" + at;
				const now = new Date();
				const user = db.user.insertOne({ name: "Crowd Person " + at, email: handle + "@example.com", emailVerified: true, createdAt: now, updatedAt: now });
				db.builderprofiles.insertOne({ userId: String(user.insertedId), handle, displayName: "Crowd Person " + at, accountType: "builder", isPublic: true, onMap: true, mapPlace, skills: [], createdAt: now, updatedAt: now });
			}
		}
	`);
}

function removeCrowd() {
	mongo(
		"db.builderprofiles.deleteMany({ handle: /^crowd-/ }); db.user.deleteMany({ email: /^crowd-.*@example.com$/ });"
	);
}

/**
 * Registers the cases. `people` returns the seeded people once the site runs,
 * `windowFor` opens a browser window signed in as one of them or as nobody.
 */
export function mapCases({ out, people, views, windowFor }) {
	const [desktop, phone] = views;

	const shot = (page, name) => {
		mkdirSync(path.join(out, "world-map"), { recursive: true });
		return page.screenshot({
			path: path.join(out, "world-map", `${name}.jpg`),
			quality: 60,
			type: "jpeg",
		});
	};

	/** Does `work` in a new window, and keeps a picture of where it failed. */
	async function withPage(person, view, work) {
		const context = await windowFor(person, view);
		const page = await context.newPage();
		try {
			await work(page);
		} catch (error) {
			await shot(page, `failed-${view.name}-${Date.now()}`).catch(() => null);
			throw error;
		} finally {
			await context.close();
		}
	}

	async function openMap(page) {
		await page.goto(`${WEB}/map`, { waitUntil: "load" });
		await pinsOf(page).first().waitFor();
		// Time for the page's own code to take over the buttons.
		await page.waitForTimeout(1500);
	}

	for (const view of views) {
		it(
			`opens the world map where its people are (${view.name})`,
			TIME,
			async () => {
				await withPage(people().ada, view, async (page) => {
					await openMap(page);
					await page.locator(`html.${view.colorScheme}`).waitFor();
					await shot(page, view.name);
					const { pins, sideways } = await mapOf(page).evaluate(
						measure,
						FINGER / 2 - 1
					);
					assert.deepEqual(
						pins.map(({ name, seen }) => [name, seen]),
						[["Japan and 1 more place nearby: 2 builders", true]]
					);
					if (view.width < 500) {
						assert.ok(pins[0].hit, "the pin is too small for a finger");
					} else {
						assert.equal(sideways, 0, "the map scrolls where it has the room");
					}
					// Ada is on the map, so it tells her where instead of "Add yourself".
					assert.equal(await titled(page, "You are on the map").count(), 1);
					assert.equal(await titled(page, "Add yourself").count(), 0);
					await page
						.getByText("Everyone can see you at Osaka, Japan.")
						.filter({ visible: true })
						.waitFor();
					await notOnMap(page, "someone who never turned the map on is on it");
				});
			}
		);
	}

	it("opens a pin of the world map with the keyboard alone", TIME, async () => {
		await withPage(people().bo, desktop, async (page) => {
			await openMap(page);
			const pin = pinsOf(page).first();
			const card = page.getByRole("dialog", { name: "Japan and 1 more place" });
			await pin.focus();
			await page.keyboard.press("Enter");
			await card.waitFor();
			await page.waitForFunction(() =>
				document.activeElement?.closest('[role="dialog"]')
			);
			await page.keyboard.press("Escape");
			await card.waitFor({ state: "hidden" });
			await page.waitForFunction(() =>
				document.activeElement
					?.getAttribute("aria-label")
					?.startsWith("Japan and 1 more place")
			);
			await page.keyboard.press("Enter");
			await card.getByRole("link", { name: "Ada Lantern" }).focus();
			await page.keyboard.press("Enter");
			await page.waitForURL(`${WEB}/people/ada`);
			await page.goBack();
			await page.waitForURL(`${WEB}/map`);
			await pin.waitFor();
		});
	});

	it("closes a place of the world map with Back on a phone", TIME, async () => {
		await withPage(people().ada, phone, async (page) => {
			await openMap(page);
			const card = page.getByRole("dialog", { name: "Japan and 1 more place" });
			await pinsOf(page).first().click();
			await card.waitFor();
			await page.waitForTimeout(600);
			await shot(page, `${phone.name}-place`);
			await page.goBack();
			await card.waitFor({ state: "hidden" });
			assert.equal(new URL(page.url()).pathname, "/map");
			await page.goForward();
			await card.waitFor();
			await page.waitForTimeout(600);
			await card.getByRole("link", { name: "Bo Harbour" }).click();
			await page.waitForURL(`${WEB}/people/bo-harbour`);
			await page.goBack();
			await page.waitForURL(`${WEB}/map`);
			await pinsOf(page).first().waitFor();
			assert.equal(await card.count(), 0, "Back opened the place again");
			const { pins } = await mapOf(page).evaluate(measure, 1);
			assert.ok(pins[0].seen, "after Back the map is somewhere empty");
		});
	});

	it(
		"puts a person on the world map, moves them and takes them off",
		TIME,
		async () => {
			const { cy } = people();
			await withPage(cy, phone, async (page) => {
				const sheet = page.getByRole("dialog", { name: "Edit profile" });
				const onMap = sheet.getByRole("checkbox", {
					name: "Show me on the world map",
				});
				const isPublic = sheet.getByRole("checkbox", {
					name: "Show my profile in public discovery",
				});
				const country = sheet.locator("#profile-map-country");
				const city = sheet.locator("#profile-map-city");
				const edit = async () => {
					await page.goto(`${WEB}/portfolio?sheet=edit`, { waitUntil: "load" });
					await sheet.waitFor();
					await page.waitForTimeout(1000);
				};
				const save = async () => {
					await sheet.getByRole("button", { name: "Save profile" }).click();
					await sheet.waitFor({ state: "hidden" });
					await openMap(page);
				};
				const cyPins = async () => {
					const { pins } = await mapOf(page).evaluate(measure, 1);
					return pins
						.map(({ name }) => name)
						.filter((name) => name.includes("Australia"));
				};
				const notThere = async (why) => {
					assert.deepEqual(await cyPins(), [], why);
					await notOnMap(page, why);
				};

				await openMap(page);
				await titled(page, "Add yourself").waitFor();
				await notThere("a place alone puts nobody on the map");

				await edit();
				assert.equal(await onMap.isChecked(), false, "the map is on by itself");
				await onMap.check();
				await country.waitFor();
				await sheet.getByRole("button", { name: "Save profile" }).click();
				assert.ok(
					await valueInput(country).evaluate(
						(field) => field.validity.valueMissing
					),
					"the map takes no country"
				);
				await pickOption(country, "au");
				await pickOption(city, "au-sydney");
				await city.scrollIntoViewIfNeeded();
				await shot(page, `${phone.name}-edit`);
				await save();
				await titled(page, "You are on the map").waitFor();
				assert.deepEqual(await cyPins(), ["Sydney, Australia: 1 builder"]);

				// From the map itself, to the country alone.
				await page.getByRole("link", { name: "Change your place" }).click();
				await sheet.waitFor();
				await city.waitFor();
				assert.equal(await pickedValue(city), "au-sydney");
				await pickOption(city, "au");
				await save();
				assert.deepEqual(await cyPins(), ["Australia: 1 builder"]);

				await edit();
				await isPublic.uncheck();
				await save();
				await titled(page, "Your profile is hidden").waitFor();
				await notThere("a hidden profile is on the map");

				await cy.profile({ mapPlace: "au-sydney", onMap: true });
				await openMap(page);
				assert.deepEqual(await cyPins(), ["Sydney, Australia: 1 builder"]);
				await edit();
				await onMap.uncheck();
				await save();
				await titled(page, "Add yourself").waitFor();
				await notThere("someone who left is still on the map");
			}).finally(() => cy.profile({ mapPlace: "au-sydney" }));
		}
	);

	it("shows a crowd on the world map without pins on pins", TIME, async () => {
		addCrowd();
		try {
			for (const view of views) {
				await withPage(null, view, async (page) => {
					await openMap(page);
					await shot(page, `${view.name}-crowd`);
					const { pins } = await mapOf(page).evaluate(measure, 1);
					const room = view.width < 500 ? FINGER : PIN;
					assert.deepEqual(tooNear(pins, room), [], "pins on pins");
					const crowd = `Singapore: ${NAMED + 5} builders`;
					assert.equal(
						pins.find(({ name }) => name === crowd)?.seen,
						true,
						`${crowd} is not in view: ${JSON.stringify(pins)}`
					);
					await page.getByRole("button", { exact: true, name: crowd }).click();
					const card = page.getByRole("dialog", { name: "Singapore" });
					await card.waitFor();
					const more = card.getByText("And 5 more.");
					await more.scrollIntoViewIfNeeded();
					await page.waitForTimeout(600);
					const box = await more.boundingBox();
					assert.ok(
						box && box.y >= 0 && box.y + box.height <= view.height,
						"the end of the crowd is off the screen"
					);
					await shot(page, `${view.name}-crowd-place`);
				});
			}
		} finally {
			removeCrowd();
		}
	});

	it("says so when nobody is on the world map", TIME, async () => {
		mongo(
			"db.builderprofiles.updateMany({ onMap: true }, { $set: { onMap: false } })"
		);
		try {
			for (const view of [desktop, phone]) {
				await withPage(null, view, async (page) => {
					await page.goto(`${WEB}/map`, { waitUntil: "load" });
					await page.getByText("Nobody is on the map yet").waitFor();
					await page.waitForTimeout(1000);
					await shot(page, `${view.name}-empty`);
					assert.equal(await mapOf(page).count(), 0);
					await page
						.getByRole("link", { name: "Edit your profile" })
						.first()
						.click();
					// A visitor signs in first and then comes back to the sheet.
					await page.waitForURL((url) => url.pathname === "/login");
					assert.equal(
						new URL(page.url()).searchParams.get("redirect") ?? "",
						"/portfolio?sheet=edit"
					);
				});
			}
		} finally {
			mongo(
				'db.builderprofiles.updateMany({ handle: { $in: ["ada", "bo-harbour"] } }, { $set: { onMap: true } })'
			);
		}
	});
}
