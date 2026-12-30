/** The made-up mail service of the newsletter and alert mails. */
export const MAIL_HOST = "send.newsletter.example";
export const outbox = [];

/**
 * What goes wrong with the first try for an address:
 * - "down": the service fails and takes nothing.
 * - "lost": it takes the mail, and its answer has no id.
 * For these addresses it keeps the ids by idempotency key, as useSend does: a
 * known key gets the first id and no second mail.
 */
export const trouble = new Map();
/** Every try for an address in `trouble`: the address and the key. */
export const tries = [];
const taken = new Map();

export const answers = {
	[MAIL_HOST]: async (request) => {
		const mail = await request.json();
		const to = [mail.to].flat().find((one) => trouble.has(one));
		if (!to) {
			outbox.push(mail);
			return Response.json({ emailId: `made-up-${outbox.length}` });
		}
		const key = request.headers.get("idempotency-key");
		const first = !tries.some((one) => one.to === to);
		tries.push({ key, to });
		if (first && trouble.get(to) === "down") {
			return Response.json({ error: "made-up trouble" }, { status: 500 });
		}
		if (!taken.has(key)) {
			outbox.push(mail);
			taken.set(key, `made-up-${outbox.length}`);
		}
		return Response.json(first ? {} : { emailId: taken.get(key) });
	},
};
