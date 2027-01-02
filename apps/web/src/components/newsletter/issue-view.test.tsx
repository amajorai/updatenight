import { describe, expect, test } from "bun:test";
import type { IssueContent, PublicIssue } from "@updatenight/types/newsletter";
import { renderToStaticMarkup } from "react-dom/server";
import { IssueView } from "./issue-view";

const CONTENT: IssueContent = {
	subject: "Ora and 2 stories from the week",
	preheader: "Ora, Iroh and the news that matters.",
	intro: "Two tools worth a look this week, led by Ora.",
	news: [
		{
			newsId: "n1",
			title: "Vercel adds guided domain setup",
			blurb: "Domain setup gets a checklist and traffic data.",
			image: "https://images.example.com/vercel.png",
			postedAt: "2026-12-01T03:00:00.000Z",
			sourceName: "Vercel",
			sourceUrl: "https://vercel.com/changelog/domains",
			url: "https://app.updatenight.com/news#n1",
		},
		{
			newsId: "n2",
			title: "Ars Technica on the encryption paper",
			blurb: "What the result does and does not imply.",
			postedAt: "2026-12-02T03:00:00.000Z",
			sourceName: "Ars Technica",
			sourceUrl: "https://arstechnica.com/security/paper",
			url: "https://app.updatenight.com/news#n2",
		},
	],
	tools: [
		{
			entryId: "e1",
			name: "Ora",
			slug: "ora",
			kind: "tool",
			tagline: "Runs Workers anywhere",
			blurb: "Runs existing Workers on any cloud.",
			image: "https://images.example.com/ora.png",
			pricing: "open-source",
			stars: 8200,
			url: "https://app.updatenight.com/tools/ora",
		},
		{
			entryId: "e2",
			name: "infer-skill",
			slug: "infer-skill",
			kind: "skill",
			tagline: "Tunes local inference",
			blurb: "Guides a local LLM server to faster answers.",
			image: "https://pub.example.r2.dev/covers/skill/infer-skill-card.png?v=1",
			url: "https://app.updatenight.com/skills/infer-skill",
		},
	],
	trending: [
		{
			name: "diagram-design",
			description: "Editorial diagrams for coding agents.",
			signal: 1234,
			url: "https://github.com/someone/diagram-design",
			videos: 3,
		},
	],
	sponsor: {
		name: "Acme Cloud",
		text: "Deploy agents next to your data.",
		url: "https://acme.example.com/?ref=updatenight",
	},
};

function issue(overrides: Partial<PublicIssue> = {}): PublicIssue {
	return {
		id: "i1",
		kind: "weekly",
		periodKey: "2026-12-05",
		preheader: CONTENT.preheader,
		sentAt: "2026-12-05T02:00:00.000Z",
		slug: "weekly-2026-12-05",
		status: "sent",
		subject: CONTENT.subject,
		locked: false,
		content: CONTENT,
		...overrides,
	};
}

describe("IssueView", () => {
	test("an open issue shows every part, with site links on the site and outlets in a new tab", () => {
		const html = renderToStaticMarkup(
			<IssueView issue={issue()} signedIn={false} />
		);

		expect(html).toContain("<h1");
		expect(html).toContain(CONTENT.subject);
		expect(html).toContain("5 Dec 2026");
		expect(html).toContain(CONTENT.intro);
		// Tools go to their pages on the site, without the origin.
		expect(html).toContain('href="/tools/ora"');
		expect(html).toContain('href="/skills/infer-skill"');
		// A headline opens its outlet in a new tab, with the site's ref.
		expect(html).toContain(
			'href="https://vercel.com/changelog/domains?ref=updatenight" rel="noopener noreferrer" target="_blank"'
		);
		expect(html).toContain("1,234 stars this week");
		expect(html).toContain("In 3 YouTube videos");
		expect(html).toContain('aria-label="Sponsor"');
		expect(html).toContain(">Sponsor</p>");
		expect(html).toContain('rel="sponsored noopener noreferrer"');
		expect(html).toContain("Get the next one by email");
		expect(html).not.toContain("Paid plans");
	});

	test("the banner is under the headline and loads first", () => {
		const html = renderToStaticMarkup(
			<IssueView
				issue={issue({
					banner: {
						alt: "Weekly digest, 5 December 2026.",
						height: 630,
						url: "https://pictures.example.com/newsletter/weekly-1.jpg",
						width: 1200,
					},
				})}
				signedIn={false}
			/>
		);
		const at = html.indexOf('alt="Weekly digest, 5 December 2026."');
		expect(at).toBeGreaterThan(html.indexOf("</h1>"));
		expect(at).toBeLessThan(html.indexOf(CONTENT.intro));
		const picture = html.slice(html.lastIndexOf("<img", at), at + 400);
		expect(picture).toContain('fetchPriority="high"');
		expect(picture).not.toContain('loading="lazy"');
	});

	test("a stored GitHub card copy is replaced by the name tile", () => {
		const html = renderToStaticMarkup(
			<IssueView issue={issue()} signedIn={false} />
		);
		expect(html).not.toContain("infer-skill-card.png");
		expect(html).toContain("images.example.com%2Fora.png");
	});

	test("an open issue without trending or sponsor leaves those parts out", () => {
		const html = renderToStaticMarkup(
			<IssueView
				issue={issue({
					content: { ...CONTENT, trending: [], sponsor: undefined },
				})}
				signedIn={false}
			/>
		);
		expect(html).not.toContain("People are talking about");
		expect(html).not.toContain('aria-label="Sponsor"');
	});

	test("a locked daily issue shows its subject and asks a visitor to sign in", () => {
		const html = renderToStaticMarkup(
			<IssueView
				issue={issue({
					kind: "daily",
					slug: "daily-2026-12-04",
					locked: true,
					content: null,
				})}
				signedIn={false}
			/>
		);
		expect(html).toContain(CONTENT.subject);
		expect(html).toContain(CONTENT.preheader);
		expect(html).toContain("Paid plans");
		expect(html).toContain(
			`href="/login?redirect=${encodeURIComponent("/newsletter/daily-2026-12-04")}"`
		);
		expect(html).toContain('href="/pricing"');
		expect(html).not.toContain("The news");
	});

	test("a member on the free plan is shown the plans, not a sign-in", () => {
		const html = renderToStaticMarkup(
			<IssueView
				issue={issue({ kind: "daily", locked: true, content: null })}
				signedIn
			/>
		);
		expect(html).toContain('href="/pricing"');
		expect(html).not.toContain("/login");
	});
});
