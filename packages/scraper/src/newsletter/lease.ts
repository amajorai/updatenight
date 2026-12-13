/**
 * A lease in the database: a small document that names who holds a job and
 * until when. Only the holder of the newsletter lease runs the newsletter
 * tick, so two servers never make or start the same send. A server that
 * dies stops renewing it, and another takes over once it has passed.
 *
 * Taking and renewing are one conditional upsert: free (passed) or already
 * ours. When another holder's lease is live the filter matches nothing, the
 * upsert tries to insert the same _id, and the unique _id refuses it; that
 * refusal is the answer "not yours".
 */
import { isDuplicateKeyError } from "@updatenight/db/duplicate-key";

export interface LeaseDocument {
	_id: string;
	holder: string;
	until: Date;
}

/** The two calls of a MongoDB collection the lease needs. */
export interface LeaseCollection {
	findOneAndUpdate(
		filter: Record<string, unknown>,
		update: Record<string, unknown>,
		options: { returnDocument: "after"; upsert: boolean }
	): Promise<unknown>;
	updateOne(
		filter: Record<string, unknown>,
		update: Record<string, unknown>
	): Promise<unknown>;
}

/** The collection of the leases; its name keeps it with the newsletter's. */
export const LEASE_COLLECTION = "newsletterleases";

/**
 * Takes the lease `name` for `holder` until `now + ttlMs`, or renews it when
 * the holder has it. True when the holder has it afterwards.
 */
export async function acquireLease(
	collection: LeaseCollection,
	input: { holder: string; name: string; now: Date; ttlMs: number }
): Promise<boolean> {
	const until = new Date(input.now.getTime() + input.ttlMs);
	try {
		await collection.findOneAndUpdate(
			{
				_id: input.name,
				$or: [{ until: { $lte: input.now } }, { holder: input.holder }],
			},
			{ $set: { holder: input.holder, until } },
			{ upsert: true, returnDocument: "after" }
		);
		return true;
	} catch (error) {
		if (isDuplicateKeyError(error)) {
			return false;
		}
		throw error;
	}
}

/** Gives the lease up at once, when the holder still has it. */
export async function releaseLease(
	collection: LeaseCollection,
	input: { holder: string; name: string; now: Date }
): Promise<void> {
	await collection.updateOne(
		{ _id: input.name, holder: input.holder },
		{ $set: { until: input.now } }
	);
}
