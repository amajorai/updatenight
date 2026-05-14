/**
 * Clears all Entry, News, Candidate, RawSource, and ScrapeJob records from local DB.
 * Run: bun packages/db/scripts/clear-catalog.ts
 * WARNING: local dev only — checks NODE_ENV before proceeding.
 */
import mongoose from "mongoose";

const uri = process.env.DATABASE_URL ?? "mongodb://localhost:27017/updatenight";

if (!uri.includes("localhost") && process.env.NODE_ENV !== "development") {
	console.error(
		"Refusing to clear non-local database. Set NODE_ENV=development or use localhost URI."
	);
	process.exit(1);
}

await mongoose.connect(uri);
console.log(`Connected to ${uri}`);

const Entry =
	mongoose.models.Entry ??
	mongoose.model("Entry", new mongoose.Schema({}, { strict: false }));
const News =
	mongoose.models.News ??
	mongoose.model("News", new mongoose.Schema({}, { strict: false }));
const Candidate =
	mongoose.models.Candidate ??
	mongoose.model("Candidate", new mongoose.Schema({}, { strict: false }));
const RawSource =
	mongoose.models.RawSource ??
	mongoose.model("RawSource", new mongoose.Schema({}, { strict: false }));
const ScrapeJob =
	mongoose.models.ScrapeJob ??
	mongoose.model("ScrapeJob", new mongoose.Schema({}, { strict: false }));

const [e, n, c, r, s] = await Promise.all([
	Entry.deleteMany({}),
	News.deleteMany({}),
	Candidate.deleteMany({}),
	RawSource.deleteMany({}),
	ScrapeJob.deleteMany({}),
]);

console.log(`Cleared:
  Entries:    ${e.deletedCount}
  News:       ${n.deletedCount}
  Candidates: ${c.deletedCount}
  RawSources: ${r.deletedCount}
  ScrapeJobs: ${s.deletedCount}`);

await mongoose.disconnect();
