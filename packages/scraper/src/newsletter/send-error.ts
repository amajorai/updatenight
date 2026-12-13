/**
 * A send that cannot happen, with a message an admin can read as it is
 * ("NEWSLETTER_USESEND_API_KEY is not set"). The admin routes answer it with a 409.
 */
export class NewsletterSendError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "NewsletterSendError";
	}
}
