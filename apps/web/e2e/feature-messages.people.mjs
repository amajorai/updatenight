// The people of feature-messages.scenes.mjs and what they wrote. They are only
// used there, so nothing they do changes what another feature sees.

import { randomUUID } from "node:crypto";
import { mongo, mongoJson } from "./real-site.stack.mjs";

export const LINK =
	"https://example.com/a-very-long-address/that-does-not-wrap/because-it-has-no-spaces-in-it-at-all/index.html";
export const LONG = `${"This message goes on for a while, as people do when they explain a thing. ".repeat(9)}\n\nIt has a second part, and a wordthatneverendsbecausenobodyputaspaceinit${"abcdefgh".repeat(9)}.`;
/** Messages a minute are counted; a test writes faster than a person. */
const NO_COUNTS = "db.public_write_budgets.deleteMany({});";

/** Dee uses the site. Eli and Dee follow each other; Gus is a stranger. */
export async function prepare({ people }) {
	const Person = people.ada.constructor;
	const dee = new Person("Dee Meadow", "dee-meadow");
	const eli = new Person(
		"Maximiliana Featherstonehaugh-Worthington",
		"maximiliana-worthington"
	);
	const gus = new Person("Gus Mill", "gus-mill");
	const hal = new Person("Hal Quiet", "hal-quiet");
	const all = { dee, eli, gus, hal };
	const ids = {};
	for (const [key, person] of Object.entries(all)) {
		await person.join();
		await person.profile();
		ids[key] = mongoJson(
			`JSON.stringify(String(db.user.findOne({ email: ${JSON.stringify(person.email)} })._id))`
		);
	}
	await dee.call("PUT", `/follows/person/${eli.handle}`);
	await eli.call("PUT", `/follows/person/${dee.handle}`);
	Object.assign(people, all);
	return { ids };
}

/** Nobody has written to anybody. */
export function startOver({ messages }) {
	const ids = JSON.stringify(Object.values(messages.ids));
	mongo(`
		const ids = ${ids};
		db.direct_messages.deleteMany({ senderId: { $in: ids } });
		db.direct_conversations.deleteMany({ members: { $in: ids } });
		db.user_blocks.deleteMany({ blockerId: { $in: ids } });
		db.message_settings.deleteMany({ userId: { $in: ids } });
		db.reports.deleteMany({ reporterId: { $in: ids } });
		${NO_COUNTS}
	`);
}

/** Starts a conversation and returns its id. */
export async function write(from, to, body) {
	const sent = await from.call("POST", "/messages/conversations", {
		body,
		clientId: randomUUID(),
		handle: to.handle,
	});
	if (!sent?.conversationId) {
		throw new Error(`${from.handle} could not write to ${to.handle}`);
	}
	return sent.conversationId;
}

export const answer = (person, id, body) =>
	person.call("POST", `/messages/conversations/${id}/messages`, {
		body,
		clientId: randomUUID(),
	});

/**
 * The messages came one minute after the other. A page that checks for new
 * ones also gets those of the last seconds again, and a test writes all of
 * them in seconds.
 */
export const aMinuteApart = (id) =>
	mongo(`db.direct_messages
		.find({ conversationId: ${JSON.stringify(id)} })
		.sort({ createdAt: -1, _id: -1 })
		.toArray()
		.forEach(({ _id }, nr) => db.direct_messages.updateOne(
			{ _id },
			{ $set: { createdAt: new Date(Date.now() - (nr + 1) * 60000) } }));`);

/** An open conversation of two people, one line after the other. */
export async function talk(first, second, lines) {
	const id = await write(first, second, lines[0]);
	for (const [at, line] of lines.slice(1).entries()) {
		if (at % 10 === 9) {
			mongo(NO_COUNTS);
		}
		await answer(at % 2 ? first : second, id, line);
	}
	return id;
}
