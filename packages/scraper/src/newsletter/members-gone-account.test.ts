import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	mock,
} from "bun:test";
import {
	NEWSLETTER_PUBLIC_ENV,
	newsletterPublicEnabled,
} from "@updatenight/config/newsletter";
import { signConfirmToken } from "@updatenight/db/newsletter-tokens";
import {
	account,
	address,
	clearTestDb,
	closeTestDb,
	ENV,
	integration,
	KEYS,
	KeepingProvider,
	LaterWork,
	NOW,
	openTestDb,
	reader,
	readerRow,
	User,
} from "./readers.fixtures.ts";

// A reader row that still names an account that was deleted. The verified
// owner of the address, or who opens the link mailed to it, gets the row.
mock.module("@updatenight/config/newsletter", () => ({
	NEWSLETTER_PUBLIC_ENV,
	newsletterPublicEnabled,
	DAILY_DIGEST_SOLD: true,
}));

// Loaded after the fixtures, which point the database at the test one.
const { linkConfirmedReader, memberNewsletter, updateMemberNewsletter } =
	await import("./members.ts");

let provider = new KeepingProvider();
let later = new LaterWork();
const deps = () => ({ env: ENV, now: NOW, provider, later: later.take });
const OFF = { weekly: false, daily: false };
const ON = { weekly: true, daily: false };

beforeAll(openTestDb, 30_000);
afterAll(closeTestDb);
beforeEach(async () => {
	provider = new KeepingProvider();
	later = new LaterWork();
	await clearTestDb();
});

/** An active reader whose account is gone. */
async function leftBehind() {
	const email = address();
	const gone = await account();
	const rowId = await reader({ email, userId: gone });
	await User.deleteOne({ _id: gone });
	return { email, gone, rowId };
}

describe("a reader row of a deleted account", () => {
	integration("belongs to the verified owner of its address", async () => {
		const { email, rowId } = await leftBehind();
		const userId = await account({ email });

		const shown = await memberNewsletter(userId, deps());

		expect(shown?.preferences).toMatchObject({
			status: "active",
			weekly: true,
		});
		expect(String((await readerRow(rowId))?.userId)).toBe(userId);
	});

	integration("can be changed by that owner", async () => {
		const { email, rowId } = await leftBehind();
		const userId = await account({ email });

		const result = await updateMemberNewsletter(userId, OFF, deps());

		expect(result.ok && result.value.preferences).toMatchObject({
			weekly: false,
		});
		const row = await readerRow(rowId);
		expect(String(row?.userId)).toBe(userId);
		expect(row?.weekly).toBe(false);
	});

	integration("stays closed to an unverified account", async () => {
		const { email, gone, rowId } = await leftBehind();
		const userId = await account({ email, emailVerified: false });

		expect((await memberNewsletter(userId, deps()))?.preferences).toBeNull();
		expect(await updateMemberNewsletter(userId, OFF, deps())).toEqual({
			ok: true,
			value: { confirmationSent: false, preferences: null },
		});

		const row = await readerRow(rowId);
		expect(String(row?.userId)).toBe(gone);
		expect(row?.weekly).toBe(true);
	});

	integration("is linked by the link mailed to its address", async () => {
		const { email, rowId } = await leftBehind();
		const userId = await account({ email, emailVerified: false });
		await updateMemberNewsletter(userId, ON, deps());
		await later.settle();
		expect(provider.messages).toHaveLength(1);

		const token = signConfirmToken(KEYS, { now: NOW, subscriberId: rowId });
		await linkConfirmedReader(token, userId, deps());

		const row = await readerRow(rowId);
		expect(String(row?.userId)).toBe(userId);
		expect(row?.status).toBe("active");
	});

	integration("is not given to an account with another address", async () => {
		const { gone, rowId } = await leftBehind();
		const userId = await account();
		const token = signConfirmToken(KEYS, { now: NOW, subscriberId: rowId });

		await linkConfirmedReader(token, userId, deps());

		expect(String((await readerRow(rowId))?.userId)).toBe(gone);
	});
});
