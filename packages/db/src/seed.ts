import { fileURLToPath } from "node:url";
import { connectMongo, syncCatalogStore } from "./index.ts";

const catalogDirectory = fileURLToPath(
	new URL("../../../catalog-store/", import.meta.url)
);

export async function seed(): Promise<void> {
	await connectMongo();
	const result = await syncCatalogStore(catalogDirectory);
	console.log(
		`Synced ${result.entries.inserted + result.entries.updated + result.entries.unchanged} catalog entries (${result.entries.inserted} inserted, ${result.entries.updated} updated, ${result.entries.unchanged} unchanged, ${result.entries.archived} archived).`
	);
}

if (process.argv[1] === import.meta.filename) {
	seed()
		.then(() => process.exit(0))
		.catch(console.error);
}
