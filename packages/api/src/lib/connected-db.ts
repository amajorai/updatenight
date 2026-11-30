/**
 * The database package with its connection open. Loaded on demand, so a
 * route module can be imported (by the app or a test) without pulling in
 * the database package at module load.
 */
export async function connectedDb() {
	const db = await import("@updatenight/db");
	await db.connectMongo();
	return db;
}
