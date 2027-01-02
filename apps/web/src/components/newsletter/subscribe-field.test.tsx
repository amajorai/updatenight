import { describe, expect, mock, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import type { MyNewsletter } from "@/src/lib/newsletter";
import type { MemberDigest } from "./use-member-digest";

let digest: MemberDigest = { status: "signed-out" };

mock.module("./use-member-digest", () => ({
	loadMyNewsletter: () => Promise.resolve({ ok: false, reason: "error" }),
	reloadMyNewsletter: () => Promise.resolve(),
	useMemberDigest: () => digest,
}));

const { SubscribeField } = await import("./subscribe-field");

const EMAIL = "member@example.com";
const TERMS = "By joining, you agree to our";
const UNVERIFIED = "Your email isn&#x27;t verified.";
const RESEND = /Resend verification email/g;

type Preferences = NonNullable<MyNewsletter["preferences"]>;

function member(
	verified: boolean,
	status?: Preferences["status"]
): MemberDigest {
	return {
		account: { email: EMAIL, verified },
		me: {
			dailyAvailable: false,
			preferences: status
				? ({ daily: false, status, weekly: true } as Preferences)
				: null,
		},
		status: "ready",
		userId: "one",
	};
}

function field(state: MemberDigest): string {
	digest = state;
	return renderToStaticMarkup(
		<SubscribeField className="mt-3 max-w-none" source="home-rail" />
	);
}

describe("the digest signup", () => {
	test("keeps the field and its note in one box, so they share their edges", () => {
		for (const state of [
			{ status: "signed-out" } as const,
			member(true),
			member(false),
			member(true, "active"),
			member(false, "pending"),
			member(true, "bounced"),
		]) {
			const html = field(state);
			expect(html.startsWith('<div class="mx-auto w-full ')).toBe(true);
			expect(html.endsWith("</div>")).toBe(true);
			expect(html.split("max-w-none")).toHaveLength(2);
		}
	});

	test("a visitor gets an empty field and the terms", () => {
		const html = field({ status: "signed-out" });
		expect(html).toContain('value=""');
		expect(html).toContain(TERMS);
		expect(html).not.toContain(UNVERIFIED);
	});

	test("a member gets their address and the terms", () => {
		const html = field(member(true));
		expect(html).toContain(`value="${EMAIL}"`);
		expect(html).toContain(TERMS);
		expect(html).not.toContain(UNVERIFIED);
	});

	test("an unverified member reads that in place of the terms", () => {
		const html = field(member(false));
		expect(html).toContain(`value="${EMAIL}"`);
		expect(html).toContain(UNVERIFIED);
		expect(html).not.toContain(TERMS);
	});

	test("a member who gets the digest sees no field, no terms and no warning", () => {
		for (const verified of [true, false]) {
			const html = field(member(verified, "active"));
			expect(html).toContain("You get the weekly digest");
			expect(html).toContain(">Manage</a>");
			expect(html).toContain(">Unsubscribe</button>");
			expect(html).not.toContain('type="email"');
			expect(html).not.toContain(TERMS);
			expect(html).not.toContain(UNVERIFIED);
		}
	});

	test("a signup that waits for its email offers one way on", () => {
		const html = field(member(false, "pending"));
		expect(html).toContain("Check your inbox to confirm.");
		expect(html.match(RESEND)).toHaveLength(1);
		expect(html).not.toContain("Email settings");
	});

	test("an address that mail cannot reach leads to the email settings", () => {
		const html = field(member(true, "bounced"));
		expect(html).toContain(">Email settings</a>");
		expect(html).not.toContain('type="email"');
	});
});
