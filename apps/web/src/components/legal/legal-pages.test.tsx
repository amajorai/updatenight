import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import PrivacyPage from "@/app/privacy/page";
import TermsPage from "@/app/terms/page";
import {
	privacyMetadata,
	STATIC_PAGES,
	termsMetadata,
} from "@/src/lib/seo/pages";
import { STATIC_SITEMAP_PATHS } from "@/src/lib/seo/sitemap";
import { ConsentLine } from "./consent-line";
import { PRIVACY_UPDATED, TERMS_UPDATED } from "./legal-meta";
import { PRIVACY_SECTIONS } from "./privacy-content";
import { TERMS_SECTIONS } from "./terms-content";

const TABLE = /<table/g;
const H2 = /<h2/g;

describe("legal pages", () => {
	test.each([
		[
			"terms",
			<TermsPage key="t" />,
			"Terms of Service",
			TERMS_SECTIONS,
			TERMS_UPDATED,
		],
		[
			"privacy",
			<PrivacyPage key="p" />,
			"Privacy Policy",
			PRIVACY_SECTIONS,
			PRIVACY_UPDATED,
		],
	] as const)("%s has its title, dates, operator, contents and contact", (_, page, title, sections, updated) => {
		const html = renderToStaticMarkup(page);
		expect(html).toContain(`>${title}</h1>`);
		expect(html).toContain(
			`Last updated <time dateTime="${updated.iso}">${updated.text}</time>`
		);
		expect(html).toContain(`Effective date: ${updated.text}`);
		expect(html).toContain("A Major Pte. Ltd.");
		expect(html).toContain('href="mailto:hello@updatenight.com"');
		// The contents list and one heading per section.
		expect(html.match(H2)).toHaveLength(sections.length + 1);
		const ids = sections.map((section) => section.id);
		expect(new Set(ids).size).toBe(ids.length);
		for (const id of ids) {
			expect(html).toContain(`href="#${id}"`);
			expect(html).toContain(`id="${id}"`);
		}
		expect(sections.at(-1)?.id).toBe("contact");
	});

	test("the terms cover what they must, and section 7 is the refund section it points to", () => {
		const ids = TERMS_SECTIONS.map((section) => section.id);
		for (const id of [
			"accounts",
			"your-content",
			"acceptable-use",
			"paid-plans",
			"termination",
			"liability",
			"law",
		]) {
			expect(ids).toContain(id);
		}
		expect(ids.indexOf("paid-plans")).toBe(6);
		const html = renderToStaticMarkup(<TermsPage />);
		expect(html).toContain("laws of Singapore");
		expect(html).toContain("full refund within 7 days");
	});

	test("the privacy policy has its tables, PDPA rights and related pages", () => {
		const html = renderToStaticMarkup(<PrivacyPage />);
		expect(html.match(TABLE)?.length).toBe(4);
		expect(html).toContain("Personal Data Protection Act 2012");
		expect(html).toContain('id="delete"');
		expect(html).toContain("Related pages:");
		expect(html).toContain('href="/terms"');
	});

	test("the privacy policy says what linked accounts store, send and leave behind", () => {
		const html = renderToStaticMarkup(<PrivacyPage />);
		expect(html).toContain("Bluesky app password or a Mastodon access token");
		expect(html).toContain("stored encrypted");
		expect(html).toContain("does not delete the copy");
		expect(html).toContain("stays valid on that network until you remove");
		expect(html).toContain("we do not keep the resume file");
	});

	test("both pages have their metadata and are in the sitemap", () => {
		expect(termsMetadata.alternates?.canonical).toBe("/terms");
		expect(privacyMetadata.alternates?.canonical).toBe("/privacy");
		expect(termsMetadata.title).toBe(STATIC_PAGES.terms.title);
		expect(privacyMetadata.robots).toEqual({ index: true, follow: true });
		const paths = STATIC_SITEMAP_PATHS.map((item) => item.path);
		expect(paths).toContain("/terms");
		expect(paths).toContain("/privacy");
	});

	test("the consent line links both pages", () => {
		const html = renderToStaticMarkup(<ConsentLine action="joining" />);
		expect(html).toContain("By joining, you agree to our");
		expect(html).toContain('href="/terms"');
		expect(html).toContain('href="/privacy"');
	});

	test("the short consent line links both pages too", () => {
		const html = renderToStaticMarkup(<ConsentLine action="joining" short />);
		expect(html).toContain('href="/terms"');
		expect(html).toContain('href="/privacy"');
		expect(html).toContain(">Terms</a>");
		expect(html).not.toContain("Terms of Service");
	});
});
