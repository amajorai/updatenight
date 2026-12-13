import mongoose from "mongoose";

const { Schema } = mongoose;

// One row per mailbox that was ever asked to confirm. Several addresses of
// the list can be one inbox ("name+1@gmail.com", "name+2@gmail.com",
// "n.ame@gmail.com"), and anybody can type any of them into the form, so
// the number of confirmation emails and the reader's "never send to this
// address" are kept here, per mailbox, and not only on the reader row.
// The id is the mailbox key of the address (mailboxKey in the scraper's
// newsletter/import-rows.ts). No address is mailed from this collection.
const newsletterMailboxSchema = new Schema(
	{
		_id: { type: String, required: true },
		// When each confirmation email of the last weeks went out, under any
		// spelling of the mailbox. Never more than the cap holds.
		sends: { type: [Date], default: undefined },
		// When the owner said no from a confirmation email. Until the owner
		// says yes again, no spelling of the mailbox is asked to confirm.
		refusedAt: { type: Date },
	},
	{ versionKey: false }
);

const NewsletterMailbox =
	mongoose.models.NewsletterMailbox ??
	mongoose.model("NewsletterMailbox", newsletterMailboxSchema);

export { NewsletterMailbox };
