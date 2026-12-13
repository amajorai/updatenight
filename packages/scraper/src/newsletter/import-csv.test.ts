import { describe, expect, it } from "bun:test";
import {
	MAX_IMPORT_ROWS,
	parseCsv,
	parseSubscriberCsv,
	SubscriberImportError,
} from "./import-csv.ts";

const BOM = String.fromCharCode(0xfe_ff);

describe("parseCsv", () => {
	it("splits fields and records", () => {
		expect(parseCsv("a,b,c\n1,2,3\n")).toEqual([
			["a", "b", "c"],
			["1", "2", "3"],
		]);
	});

	it("reads quoted commas, line breaks and doubled quotes", () => {
		expect(
			parseCsv('name,note\n"Lee, Ann","said ""hi""\nthen left"\n')
		).toEqual([
			["name", "note"],
			["Lee, Ann", 'said "hi"\nthen left'],
		]);
	});

	it("reads CRLF, a lone CR and a byte order mark", () => {
		expect(parseCsv(`${BOM}email\r\na@example.com\rc@example.org`)).toEqual([
			["email"],
			["a@example.com"],
			["c@example.org"],
		]);
	});

	it("keeps empty fields and drops blank lines", () => {
		expect(parseCsv("a,,c\n\n,\n\r\n")).toEqual([
			["a", "", "c"],
			["", ""],
		]);
	});

	it("keeps a quote inside an unquoted field as text", () => {
		expect(parseCsv('5" screen,x')).toEqual([['5" screen', "x"]]);
	});

	it("reads a last record without a line break and an empty quoted field", () => {
		expect(parseCsv('a,""')).toEqual([["a", ""]]);
	});

	it("refuses a file that ends inside quotes", () => {
		expect(() => parseCsv('a,"open\n')).toThrow(SubscriberImportError);
	});
});

const SUBSTACK = [
	"email,active_subscription,expiry,plan,email_disabled,created_at,first_payment_at",
	"Ann@Example.com,false,,free,false,2024-03-01T12:00:00.000Z,",
	"paid@example.com,true,2027-01-01,paid,FALSE,2025-06-10 08:30:00,2025-06-10",
	"gone@example.com,false,,free,true,2023-01-01T00:00:00.000Z,",
	"nodate@example.com,false,,free,false,,",
].join("\r\n");

describe("parseSubscriberCsv", () => {
	it("reads a Substack export: address, join date and the left flag", () => {
		const rows = parseSubscriberCsv(SUBSTACK);
		expect(rows).toHaveLength(4);
		expect(rows[0]).toEqual({
			email: "Ann@Example.com",
			disabled: false,
			createdAt: new Date("2024-03-01T12:00:00.000Z"),
		});
		expect(rows[1]?.disabled).toBe(false);
		expect(rows[1]?.createdAt).toBeInstanceOf(Date);
		expect(rows[2]?.disabled).toBe(true);
		expect(rows[3]).toEqual({ email: "nodate@example.com", disabled: false });
	});

	it("matches header names without case and finds the column anywhere", () => {
		const rows = parseSubscriberCsv(
			"Name,EMAIL,Created_At\nAnn,ann@example.com,2024-01-02\n"
		);
		expect(rows).toEqual([
			{
				email: "ann@example.com",
				disabled: false,
				createdAt: new Date("2024-01-02"),
			},
		]);
	});

	it("reads a list with only an email column", () => {
		expect(parseSubscriberCsv("email\na@example.com\nb@example.com")).toEqual([
			{ email: "a@example.com", disabled: false },
			{ email: "b@example.com", disabled: false },
		]);
	});

	it("reads one address per line without a header", () => {
		expect(parseSubscriberCsv("a@example.com\nb@example.com\n")).toEqual([
			{ email: "a@example.com", disabled: false },
			{ email: "b@example.com", disabled: false },
		]);
	});

	it("passes a broken address on, for the import to count as invalid", () => {
		expect(parseSubscriberCsv("email\nnot an address\n")).toEqual([
			{ email: "not an address", disabled: false },
		]);
	});

	it("answers no rows for an empty file", () => {
		expect(parseSubscriberCsv("")).toEqual([]);
		expect(parseSubscriberCsv(`${BOM}\r\n`)).toEqual([]);
	});

	it("refuses a file without an address column", () => {
		expect(() => parseSubscriberCsv("name,plan\nAnn,free\n")).toThrow(
			'no "email" column'
		);
	});

	it("refuses more rows than one import takes", () => {
		const text = `email\n${"a@example.com\n".repeat(MAX_IMPORT_ROWS + 1)}`;
		expect(() => parseSubscriberCsv(text)).toThrow("at most 50000");
	});

	it("refuses a file larger than 8 MB", () => {
		const text = `email\n${"x".repeat(8 * 1024 * 1024)}`;
		expect(() => parseSubscriberCsv(text)).toThrow("larger than 8 MB");
	});
});
