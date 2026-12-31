/**
 * Marks a merchant address after an unsubscribe, a bounce or a complaint.
 * Two shops can have the same address, and the mark is about the address:
 * every contact with it gets the mark, not only the one that was mailed.
 */
export async function markDealAddress(
	contactId: unknown,
	flag: "bounced" | "complained" | "optedOut",
	extra: { bouncedAt?: Date; optedOutAt?: Date } = {}
): Promise<void> {
	const { MerchantContact } = await import("@updatenight/db");
	// Only contacts without the mark, so the time stays that of the first one.
	const unmarked = { [flag]: { $ne: true } };
	const update = { $set: { [flag]: true, ...extra } };
	await MerchantContact.updateOne({ _id: contactId, ...unmarked }, update);
	const contact = (await MerchantContact.findById(contactId)
		.select("email")
		.lean()) as { email?: string } | null;
	const email = contact?.email;
	if (!email?.trim()) {
		return;
	}
	const spellings = [...new Set([email, email.trim().toLowerCase()])];
	await MerchantContact.updateMany(
		{ email: { $in: spellings }, ...unmarked },
		update
	);
}
