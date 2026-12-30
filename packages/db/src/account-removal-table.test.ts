import { describe, expect, it } from "bun:test";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import mongoose from "mongoose";
import {
	ACCOUNT_DATA,
	type AccountDataRule,
	NOTHING_PERSONAL,
} from "./account-removal-table.ts";

// Every model of the site, loaded from its file: a new one is found here
// without anybody adding it to a list.
mongoose.set("autoCreate", false);
mongoose.set("autoIndex", false);
const MODELS = join(import.meta.dir, "models");
const MODEL_FILE = /\.model\.ts$/;
await Promise.all(
	readdirSync(MODELS)
		.filter((file) => MODEL_FILE.test(file))
		.map((file) => import(join(MODELS, file)))
);

// Field names that hold the id of a person.
const PERSON =
	/(?:^|\.)(?:by|members|participantIds|userId|userOrSession|(?:actor|author|blocked|blocker|creator|follower|inviter|member|organizer|owner|person|reporter|sender|viewer)Id|\w+(?:By|UserIds?))$/;

interface Field {
	name: string;
	person: boolean;
}

function fieldsOf(schema: mongoose.Schema, prefix = ""): Field[] {
	const fields: Field[] = [];
	schema.eachPath((path, type) => {
		const name = `${prefix}${path}`;
		const options = type.options as { ref?: unknown } | undefined;
		fields.push({ name, person: PERSON.test(name) || options?.ref === "User" });
		const inner = (type as { schema?: mongoose.Schema }).schema;
		if (inner) {
			fields.push(...fieldsOf(inner, `${name}.`));
		}
	});
	return fields;
}

const ruledFields = (rule: AccountDataRule) => [
	...(rule.takeOut ?? []),
	...(rule.remove ?? []).map(({ field }) => field),
	...(rule.change ?? []).map(({ by }) => by.field),
];

/** The fields with a person's id that nobody decided about. */
function undecided(
	schema: mongoose.Schema,
	rule: AccountDataRule | undefined
): string[] {
	const people = fieldsOf(schema)
		.filter(({ person }) => person)
		.map(({ name }) => name);
	if (!rule) {
		return people;
	}
	// A step or a stated reason covers the whole collection.
	if (rule.step || (rule.keep && rule.keep !== NOTHING_PERSONAL)) {
		return [];
	}
	const ruled = new Set(ruledFields(rule));
	return people.filter((name) => !ruled.has(name));
}

const models = Object.entries(mongoose.models);

describe("what happens to each collection when an account is deleted", () => {
	it("names every model, and no model that is gone", () => {
		expect(models.length).toBeGreaterThan(80);
		expect(models.map(([name]) => name).sort()).toEqual(
			Object.keys(ACCOUNT_DATA).sort()
		);
	});

	it("uses the collection each model is stored in", () => {
		const real = models.map(([name, model]) => [name, model.collection.name]);
		const named = models.map(([name]) => [
			name,
			ACCOUNT_DATA[name]?.collection,
		]);
		expect(named).toEqual(real);
	});

	it("decides about every field that holds a person's id", () => {
		const open = models.flatMap(([name, model]) =>
			undecided(model.schema, ACCOUNT_DATA[name]).map(
				(field) => `${name}.${field}`
			)
		);
		expect(open).toEqual([]);
	});

	it("says something about every collection", () => {
		const silent = Object.entries(ACCOUNT_DATA)
			.filter(
				([, rule]) => ruledFields(rule).length === 0 && !rule.step && !rule.keep
			)
			.map(([name]) => name);
		expect(silent).toEqual([]);
	});

	it("only names fields the collection has", () => {
		const wrong = models.flatMap(([name, model]) =>
			ruledFields(ACCOUNT_DATA[name] as AccountDataRule)
				.filter((field) => !model.schema.path(field))
				.map((field) => `${name}.${field}`)
		);
		expect(wrong).toEqual([]);
	});

	it("notices a new collection, and a new person in a known one", () => {
		const diary = new mongoose.Schema({
			readers: [{ userId: String }],
			writtenBy: String,
		});
		expect(undecided(diary, undefined).sort()).toEqual([
			"readers.userId",
			"writtenBy",
		]);
		expect(
			undecided(diary, { collection: "diaries", keep: NOTHING_PERSONAL }).sort()
		).toEqual(["readers.userId", "writtenBy"]);
		expect(
			undecided(diary, {
				collection: "diaries",
				remove: [{ field: "writtenBy" }],
			})
		).toEqual(["readers.userId"]);
	});
});
