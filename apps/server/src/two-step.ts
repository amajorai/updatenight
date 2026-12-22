/**
 * Two-step sign-in for admins, run inside the server container (a third entry
 * of the bundle, tsdown.config.ts):
 *
 *   docker exec <server container> bun run dist/two-step.mjs
 *   docker exec <server container> bun run dist/two-step.mjs --start --write
 *   docker exec <server container> bun run dist/two-step.mjs --reset <email or id> --reason "Lost phone" --write
 *
 * The last one is the way back in for the only admin
 * (packages/auth/src/two-step/command.ts).
 */
import { auth } from "@updatenight/auth";
import { runTwoStepCommand } from "@updatenight/auth/two-step/command";
import { mongoTwoStepStore } from "@updatenight/auth/two-step/store";
import { isStaffRole } from "@updatenight/config/two-step";
import { client, connectMongo } from "@updatenight/db";

interface UserRow {
	_id: { toString: () => string };
	email?: string;
	role?: unknown;
	twoFactorEnabled?: boolean;
}

const users = client.db().collection("user");
const HAS_STAFF_ROLE = /admin|editor/;

await connectMongo();
process.exit(
	await runTwoStepCommand(process.argv.slice(2), {
		findAccount: async (account) => {
			const email = account.trim().toLowerCase();
			const rows = (await users
				.find(
					{
						$or: [
							{ email },
							{ $expr: { $eq: [{ $toString: "$_id" }, email] } },
						],
					},
					{ projection: { _id: 1 } }
				)
				.toArray()) as unknown as UserRow[];
			return rows.length === 1 && rows[0] ? rows[0]._id.toString() : null;
		},
		log: (line) => console.log(line),
		staff: async () => {
			const rows = (await users
				.find(
					{ role: HAS_STAFF_ROLE },
					{ projection: { role: 1, twoFactorEnabled: 1 } }
				)
				.toArray()) as unknown as UserRow[];
			return rows
				.filter((row) => isStaffRole(row.role))
				.map((row) => ({
					app: row.twoFactorEnabled === true,
					id: row._id.toString(),
				}));
		},
		store: mongoTwoStepStore(async () => (await auth.$context).adapter),
	})
);
