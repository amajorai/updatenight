import { connectMongo, Entry } from "@updatenight/db";

await connectMongo();
const id = "6a06d3e9c339b1f661bbeac6";
const r = await Entry.updateMany(
	{ _id: { $in: [id] } },
	{ $set: { status: "mongoose-test" } }
);
console.log("Result:", JSON.stringify(r));
const e = await Entry.findById(id, { status: 1, slug: 1 });
console.log("After:", JSON.stringify(e));
await Entry.findByIdAndUpdate(id, { $set: { status: "draft" } });
process.exit(0);
