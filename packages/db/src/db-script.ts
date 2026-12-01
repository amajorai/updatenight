/**
 * Plumbing of the database scripts that run from the command line
 * (`bun run packages/db/src/<script>.ts`): connect, work, always disconnect,
 * and exit with 1 after printing a failure.
 */

type Db = typeof import("./index.ts");

/**
 * Opens the Mongo connection, runs `work` with the database package and
 * closes the connection again, also when `work` throws. The package is
 * loaded on demand, so a script module can be imported without it.
 */
export async function withMongo(
	work: (db: Db) => Promise<void>
): Promise<void> {
	const db = await import("./index.ts");
	const mongo = await db.connectMongo();
	try {
		await work(db);
	} finally {
		await mongo.disconnect();
	}
}

/**
 * Runs `main` when `moduleFile` (the caller's `import.meta.filename`) is the
 * file started from the command line, not when the module is imported. A
 * failure is printed and ends the process with exit code 1.
 */
export function runWhenStarted(
	moduleFile: string,
	main: () => Promise<void>
): void {
	if (process.argv[1] !== moduleFile) {
		return;
	}
	main().catch((error) => {
		console.error(error);
		process.exit(1);
	});
}
