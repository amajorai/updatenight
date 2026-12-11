import { describe, expect, it } from "bun:test";
import {
	canManageMail,
	isMailOwner,
	parseOwnerEmails,
	readMailConfig,
} from "./access.ts";

const OWNERS = parseOwnerEmails(" Boss@UpdateNight.com, ,second@example.com ");
const owner = { id: "u-owner", email: "boss@updatenight.com", role: "admin" };
const admin = { id: "u-admin", email: "admin2@example.com", role: "admin" };

describe("readMailConfig", () => {
	const full = {
		CLOUDFLARE_EMAIL_ROUTING_TOKEN: "t",
		CLOUDFLARE_ZONE_ID: "z",
		CLOUDFLARE_ACCOUNT_ID: "a",
	};

	it("is set only when the token, zone and account are all there", () => {
		expect(readMailConfig(full)).toEqual({
			token: "t",
			zoneId: "z",
			accountId: "a",
		});
		for (const name of Object.keys(full)) {
			expect(readMailConfig({ ...full, [name]: undefined })).toBeNull();
			expect(readMailConfig({ ...full, [name]: "  " })).toBeNull();
		}
		expect(readMailConfig({})).toBeNull();
	});
});

describe("owners", () => {
	it("reads MAIL_OWNER_EMAILS as lowercased emails", () => {
		expect([...OWNERS].toSorted()).toEqual([
			"boss@updatenight.com",
			"second@example.com",
		]);
		expect(parseOwnerEmails(undefined).size).toBe(0);
	});

	it("needs the admin role as well as a listed email", () => {
		expect(isMailOwner(owner, OWNERS)).toBe(true);
		expect(isMailOwner({ ...owner, role: "editor" }, OWNERS)).toBe(false);
		expect(isMailOwner(admin, OWNERS)).toBe(false);
	});
});

describe("canManageMail", () => {
	it("lets an admin manage only their own address", () => {
		expect(canManageMail(admin, admin.id, OWNERS)).toBe(true);
		expect(canManageMail(admin, owner.id, OWNERS)).toBe(false);
	});

	it("lets an owner manage every admin's address", () => {
		expect(canManageMail(owner, owner.id, OWNERS)).toBe(true);
		expect(canManageMail(owner, admin.id, OWNERS)).toBe(true);
	});

	it("lets nobody without the admin role manage an address", () => {
		for (const role of ["editor", "user", undefined]) {
			const viewer = { id: "u-x", email: "boss@updatenight.com", role };
			expect(canManageMail(viewer, viewer.id, OWNERS)).toBe(false);
		}
	});

	it("has no owners while MAIL_OWNER_EMAILS is empty", () => {
		expect(canManageMail(owner, admin.id, parseOwnerEmails(""))).toBe(false);
	});
});
