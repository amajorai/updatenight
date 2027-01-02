// The events part of #492: an admin changes one field of an event in a form
// that is not fresh any more. Everything else stays as it is stored. All that
// is wrong is said together at the end.

import { mongoJson } from "./real-site.stack.mjs";

const KEY = "admin-proof-events";
const VIEWS = ["1440-light", "1440-dark", "390-light", "390-dark"];
const WAIT_MS = 15_000;

const row = (id) =>
	mongoJson(
		`JSON.stringify(db.buildevents.findOne({ _id: ObjectId("${id}") }))`
	);

async function addEvent(root, title, more) {
	const made = await root.call("POST", "/admin/events", {
		description: "An evening to show what you built with agents this month.",
		endsAt: "2027-08-20T14:00:00.000Z",
		prize: "A lamp",
		startsAt: "2027-08-20T11:00:00.000Z",
		tags: ["agents"],
		title,
		type: "meetup",
		...more,
	});
	if (!made?.id) {
		throw new Error(`${title} was not made`);
	}
	return { id: made.id, title };
}

export async function prepare({ people }) {
	const proofAdmin = new people.ada.constructor("Otto Proof", "otto-proof");
	await proofAdmin.join("admin");
	Object.assign(people, { proofAdmin });
	const hall = {};
	const online = {};
	for (const view of VIEWS) {
		hall[view] = await addEvent(people.root, `Hall meetup ${view}`, {
			location: "Harbour Hall",
			mode: "in-person",
		});
		online[view] = await addEvent(people.root, `Online meetup ${view}`, {
			location: "Discord",
			mode: "online",
		});
	}
	return { hall, online };
}

async function edit(page, title) {
	await page
		.getByRole("button", { exact: true, name: `Edit ${title}` })
		.click();
	const form = page.getByRole("dialog", { name: "Edit event" });
	await form.waitFor();
	return form;
}

/** Saves; returns what the form says is wrong, or nothing when it closes. */
async function save(form) {
	await form.getByRole("button", { name: "Save changes" }).click();
	const wrong = form.getByRole("alert");
	return Promise.any([
		form.waitFor({ state: "hidden", timeout: WAIT_MS }).then(() => null),
		wrong.waitFor({ timeout: WAIT_MS }).then(() => wrong.innerText()),
	]);
}

export const scenes = [
	{
		as: "root",
		name: "i492-events",
		play: async ({ open, page, shot, site, view }) => {
			const wrong = [];
			const check = (right, words) => {
				if (!right) {
					wrong.push(words);
				}
			};
			const { hall, online } = {
				hall: site[KEY].hall[view.name],
				online: site[KEY].online[view.name],
			};

			await open("/admin/events");
			const form = await edit(page, online.title);
			// Meanwhile the other admin changes the prize, and sends the rest too.
			await site.people.proofAdmin.call("PATCH", `/admin/events/${online.id}`, {
				location: "Discord",
				prize: "Two lamps",
				tags: ["agents"],
			});
			check(row(online.id).prize === "Two lamps", "the prize was not stored");
			const newTitle = `${online.title}, at last`;
			await form.locator("#event-title").fill(newTitle);
			await shot("i492-events-1-only-the-title");
			const said = await save(form);
			check(said === null, `online: the form says "${said}"`);
			const { location, prize, tags, title } = row(online.id);
			check(title === newTitle, `online: the title is "${title}"`);
			check(
				prize === "Two lamps" &&
					location === "Discord" &&
					JSON.stringify(tags) === '["agents"]',
				`online: after a new title alone the prize is "${prize}", the place "${location}", the topics ${JSON.stringify(tags)}`
			);
			await open("/admin/events");
			await edit(page, title);
			await shot("i492-events-2-after-saving");

			await open("/admin/events");
			const other = await edit(page, hall.title);
			await other.locator("#event-title").fill(`${hall.title}, at last`);
			const refused = await save(other);
			await shot("i492-events-3-in-person");
			check(
				refused === null,
				`in person: a new title alone is refused with "${refused}"`
			);
			check(
				row(hall.id).title === `${hall.title}, at last`,
				"in person: the new title is not stored"
			);

			await open("/admin/events");
			await page.getByRole("button", { name: `Cancel ${hall.title}` }).click();
			const toast = page.locator("[data-sonner-toast]").first();
			await toast.waitFor();
			await shot("i492-events-4-cancel");
			check(
				row(hall.id).status === "cancelled",
				`in person: Cancel does not cancel it, it says "${await toast.innerText()}"`
			);
			if (wrong.length > 0) {
				throw new Error(wrong.join(" | "));
			}
		},
	},
];
