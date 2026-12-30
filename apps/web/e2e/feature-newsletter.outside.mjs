/** The made-up mail service of the newsletter and alert mails. */
export const MAIL_HOST = "send.newsletter.example";
export const outbox = [];

export const answers = {
	[MAIL_HOST]: async (request) => {
		const mail = await request.json();
		outbox.push(mail);
		return Response.json({ emailId: `made-up-${outbox.length}` });
	},
};
