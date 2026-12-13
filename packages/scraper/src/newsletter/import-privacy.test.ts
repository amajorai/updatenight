// The privacy of an import (rule A3): an uploaded list lives in memory only.
// Nothing of it reaches a file, the console, the counts the audit line is
// made of, or an error message. Every row here is made up.
import "./select-test-env.ts";
import { afterEach, beforeEach, describe, expect, it, spyOn } from "bun:test";
import fs from "node:fs";
import fsp from "node:fs/promises";
import { NewsletterSubscriber } from "@updatenight/db";
import { importSubscribers, SubscriberImportStoppedError } from "./import.ts";
import { parseSubscriberCsv, SubscriberImportError } from "./import-csv.ts";
import { memoryImportStore } from "./import-store.fixtures.ts";

/** Substack's subscriber export, its seven columns, with made-up readers. */
const MADE_UP_CSV = [
	"email,active_subscription,expiry,plan,email_disabled,created_at,first_payment_at",
	"ada.reader@example.com,false,,,false,2024-03-02T10:00:00.000Z,",
	" BEN.Reader@Example.com ,true,2027-01-01T00:00:00.000Z,yearly,false,2023-11-20T08:30:00.000Z,2023-11-20T08:31:00.000Z",
	"cy.left@example.com,false,,,true,2022-06-01T00:00:00.000Z,",
	"ben.reader@example.com,false,,,false,2024-01-01T00:00:00.000Z,",
	"not-an-address,false,,,false,2024-01-01T00:00:00.000Z,",
	"dee.known@example.com,false,,,false,2021-01-01T00:00:00.000Z,",
].join("\n");

const ADDRESSES = [
	"ada.reader",
	"ben.reader",
	"cy.left",
	"dee.known",
	"not-an-address",
];

/** True when the text holds any made-up address of the file, in any case. */
function quotesAnAddress(text: string): boolean {
	const lower = text.toLowerCase();
	return ADDRESSES.some((name) => lower.includes(name));
}

/** Every way a module could put bytes on disk, on both fs modules. */
const FS_WRITES = [
	"appendFile",
	"appendFileSync",
	"copyFile",
	"copyFileSync",
	"cp",
	"cpSync",
	"createWriteStream",
	"mkdir",
	"mkdirSync",
	"mkdtemp",
	"mkdtempSync",
	"open",
	"openSync",
	"rename",
	"renameSync",
	"write",
	"writeFile",
	"writeFileSync",
	"writeSync",
] as const;
const CONSOLE_METHODS = ["debug", "error", "info", "log", "trace", "warn"];
const DISK_IMPORT_RE = /from "(node:)?(fs|fs\/promises|os|child_process)"/;
const PRINT_OR_WRITE_RE = /console\.|Bun\.write|tmpdir/;

interface Row {
	_id: string;
	[field: string]: unknown;
}

let rows: Row[] = [];
let diskWrites: string[] = [];
let printed: string[] = [];
let restore: (() => void)[] = [];

function spyAll(target: object, names: readonly string[], seen: string[]) {
	for (const name of names) {
		if (typeof (target as Record<string, unknown>)[name] !== "function") {
			continue;
		}
		const spy = spyOn(target as Record<string, () => unknown>, name);
		spy.mockImplementation((...args: unknown[]) => {
			seen.push(`${name} ${args.map(String).join(" ")}`);
			throw new Error(`${name} was called during an import`);
		});
		restore.push(() => spy.mockRestore());
	}
}

/** The database calls of the import store, kept in `rows`. */
function fakeDatabase() {
	const find = spyOn(NewsletterSubscriber, "find").mockImplementation(
		((filter: { email: { $in: string[] } }) => ({
			select: () => ({
				lean: () =>
					Promise.resolve(
						rows.filter((row) => filter.email.$in.includes(row.email as string))
					),
			}),
		})) as never
	);
	const bulkWrite = spyOn(NewsletterSubscriber, "bulkWrite").mockImplementation(
		((operations: { insertOne: { document: Record<string, unknown> } }[]) => {
			for (const operation of operations) {
				rows.push({
					_id: `r${rows.length + 1}`,
					...operation.insertOne.document,
				});
			}
			return Promise.resolve({});
		}) as never
	);
	const updateMany = spyOn(
		NewsletterSubscriber,
		"updateMany"
	).mockImplementation((() => Promise.resolve({ modifiedCount: 0 })) as never);
	restore.push(
		() => find.mockRestore(),
		() => bulkWrite.mockRestore(),
		() => updateMany.mockRestore()
	);
	return { bulkWrite };
}

beforeEach(() => {
	rows = [
		{
			_id: "known",
			email: "dee.known@example.com",
			source: "site",
			status: "active",
		},
	];
	diskWrites = [];
	printed = [];
	restore = [];
	spyAll(fs, FS_WRITES, diskWrites);
	spyAll(fsp, FS_WRITES, diskWrites);
	spyAll(console, CONSOLE_METHODS, printed);
	const bunWrite = spyOn(globalThis.Bun, "write").mockImplementation((() => {
		diskWrites.push("Bun.write");
		throw new Error("Bun.write was called during an import");
	}) as never);
	restore.push(() => bunWrite.mockRestore());
});

afterEach(() => {
	for (const undo of restore.reverse()) {
		undo();
	}
});

/** The error a promise or a call ends with. */
async function failureOf(work: () => unknown): Promise<Error> {
	try {
		await work();
	} catch (error) {
		return error as Error;
	}
	throw new Error("it did not fail");
}

describe("an import of a Substack export", () => {
	it("is checked and written in memory and the database only", async () => {
		fakeDatabase();
		const dry = await importSubscribers(
			parseSubscriberCsv(MADE_UP_CSV),
			"substack",
			{ dryRun: true }
		);
		expect(dry).toMatchObject({
			total: 6,
			added: 2,
			existing: 2,
			unsubscribed: 1,
			invalid: 1,
			confirmationsQueued: 0,
		});
		expect(rows).toHaveLength(1);
		const run = await importSubscribers(
			parseSubscriberCsv(MADE_UP_CSV),
			"substack",
			{ dryRun: false }
		);
		expect(run).toMatchObject({ added: 2, unsubscribed: 1 });
		// The reader who left Substack is kept from every email, the form's
		// confirmation included; nobody new is queued for an email.
		expect(rows.find((row) => row.email === "cy.left@example.com")).toEqual(
			expect.objectContaining({
				status: "unsubscribed",
				confirmRefusedAt: expect.any(Date),
			})
		);
		expect(rows.some((row) => "importConfirmQueuedAt" in row)).toBe(false);
		// The counts are what the audit line is made of.
		expect(quotesAnAddress(JSON.stringify([dry, run]))).toBe(false);
		expect(diskWrites).toEqual([]);
		expect(printed).toEqual([]);
	});

	it("says what is wrong with a file without quoting it", async () => {
		const files = [
			// No email column: the first line is not an address either.
			"name,plan\nAda,free",
			// A quote that never closes, around an address.
			'email\n"ada.reader@example.com,false',
			// Too many rows.
			`email\n${"ben.reader@example.com\n".repeat(50_001)}`,
		];
		for (const file of files) {
			const error = await failureOf(() => parseSubscriberCsv(file));
			expect(error).toBeInstanceOf(SubscriberImportError);
			expect(quotesAnAddress(error.message)).toBe(false);
		}
		expect(diskWrites).toEqual([]);
		expect(printed).toEqual([]);
	});

	it("answers a database failure in counts, without the driver's words", async () => {
		const { bulkWrite } = fakeDatabase();
		// A driver error that quotes a row, as a write error can.
		bulkWrite.mockImplementation((() =>
			Promise.reject(
				Object.assign(
					new Error('write failed for { email: "ada.reader@example.com" }'),
					{ code: 121 }
				)
			)) as never);
		const error = await failureOf(() =>
			importSubscribers(parseSubscriberCsv(MADE_UP_CSV), "substack", {
				dryRun: false,
			})
		);
		expect(error).toBeInstanceOf(SubscriberImportStoppedError);
		expect(error.message).toStartWith(
			"The import stopped at the database with 0 of 3 new readers surely written"
		);
		expect(error.cause).toBeUndefined();
		expect(quotesAnAddress(`${error.message} ${error.stack}`)).toBe(false);
		expect(diskWrites).toEqual([]);
		expect(printed).toEqual([]);
	});
});

describe("a reader list that fails in any call", () => {
	/** What MongoDB says of a duplicate key: it quotes the value. */
	const E11000 =
		'E11000 duplicate key error collection: updatenight.newslettersubscribers index: email_1 dup key: { email: "ada.reader@example.com" }';

	it("is answered in counts, never with the failure's words", async () => {
		for (const failing of ["knownReaders", "unsubscribeLeft", "insertNew"]) {
			const store = memoryImportStore([
				// A reader of an earlier Substack import who left since.
				{ email: "cy.left@example.com", source: "substack", status: "active" },
			]);
			store[failing as "insertNew"] = () => Promise.reject(new Error(E11000));
			const error = await failureOf(() =>
				importSubscribers(parseSubscriberCsv(MADE_UP_CSV), "substack", {
					dryRun: false,
					store,
				})
			);
			expect(error).toBeInstanceOf(SubscriberImportStoppedError);
			expect((error as SubscriberImportStoppedError).written).toBe(0);
			expect(error.cause).toBeUndefined();
			expect(quotesAnAddress(`${error.message} ${error.stack}`)).toBe(false);
			expect(error.message).not.toContain("E11000");
			expect(store.written).toEqual([]);
		}
		expect(diskWrites).toEqual([]);
		expect(printed).toEqual([]);
	});
});

describe("the import modules", () => {
	it("import nothing that writes files, prints or makes temp folders", async () => {
		const modules = [
			"import.ts",
			"import-csv.ts",
			"import-rows.ts",
			"import-store.ts",
		];
		for (const name of modules) {
			const source = await fsp.readFile(new URL(name, import.meta.url), "utf8");
			expect(source).not.toMatch(DISK_IMPORT_RE);
			expect(source).not.toMatch(PRINT_OR_WRITE_RE);
		}
	});
});
