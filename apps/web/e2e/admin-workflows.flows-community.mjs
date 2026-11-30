// Builder profile, project, talent and community flows.

import assert from "node:assert/strict";
import { flow, pageForRole, webUrl } from "./admin-workflows.fixture.mjs";
import {
	waitForMockState,
	waitForText,
} from "./admin-workflows.page-helpers.mjs";
import {
	seedPublicProfile,
	seedSecondShowcaseProject,
	seedShowcaseProject,
} from "./admin-workflows.seeds.mjs";
import { state } from "./admin-workflows.state.mjs";

export function registerCommunityFlows() {
	flow(
		"creates a public builder profile and publishes a portfolio project",
		async () => {
			const page = await pageForRole("user");
			await page.goto(`${webUrl}/portfolio`, { waitUntil: "domcontentloaded" });
			await page.waitForLoadState("networkidle");
			await page
				.getByRole("heading", { name: "A home for what you make." })
				.waitFor();

			await page.getByLabel("Display name").fill("Regression Builder");
			await page.getByLabel("Profile handle").fill("regression-builder");
			await page.getByLabel("I am here as").selectOption("builder");
			await page.getByLabel("Headline").fill("Building tools that ship");
			await page.getByLabel("Location").fill("Singapore");
			await page.getByLabel("Website").fill("https://portfolio.example.test");
			await page
				.getByLabel("About")
				.fill("I build small tools for software teams.");
			await page.getByLabel("Skills").fill("TypeScript, UX, AI");
			await page.getByLabel("Open to opportunities").check();
			await page.getByRole("button", { name: "Create profile" }).click();
			await waitForMockState(
				"the builder profile to persist",
				() => state.publicProfile?.handle === "regression-builder"
			);
			assert.deepEqual(state.publicProfile, {
				accountType: "builder",
				bio: "I build small tools for software teams.",
				displayName: "Regression Builder",
				handle: "regression-builder",
				headline: "Building tools that ship",
				isPublic: true,
				location: "Singapore",
				openToWork: true,
				projectCount: 0,
				skills: ["TypeScript", "UX", "AI"],
				websiteUrl: "https://portfolio.example.test",
			});
			await page.getByRole("link", { name: "View public page" }).waitFor();

			await page
				.getByLabel("Project name")
				.fill("Regression Portfolio Project");
			await page.getByLabel("What is it?").selectOption("website");
			await page
				.getByLabel("One-line description")
				.fill("A complete portfolio project flow.");
			await page.getByLabel("Category").fill("Developer tools");
			await page.getByLabel("Tags").fill("AI, testing");
			await page
				.getByLabel("Live project link")
				.fill("https://project.example.test");
			await page
				.getByLabel("Source code")
				.fill("https://github.com/example/project");
			await page
				.getByLabel("What did you build?")
				.fill("A project created by the browser regression suite.");
			await page.getByLabel("Card color").selectOption("blue");
			await page.getByRole("button", { name: "Add project" }).click();
			await waitForMockState(
				"the portfolio project to persist",
				() => state.portfolioProjects.length === 1
			);
			const { createdAt, ...savedProject } = state.portfolioProjects[0];
			assert.equal(Number.isFinite(Date.parse(createdAt)), true);
			assert.deepEqual(savedProject, {
				category: "Developer tools",
				coverStyle: "blue",
				demoUrl: "https://project.example.test",
				description: "A project created by the browser regression suite.",
				id: "portfolio-project-1",
				owner: {
					handle: "regression-builder",
					name: "Regression Builder",
				},
				sourceUrl: "https://github.com/example/project",
				tagline: "A complete portfolio project flow.",
				tags: ["AI", "testing"],
				title: "Regression Portfolio Project",
				type: "website",
			});
			await page
				.getByRole("link", {
					name: "Regression Portfolio Project",
					exact: true,
				})
				.waitFor();

			await page.getByRole("link", { name: "View public page" }).click();
			await page.waitForURL(`${webUrl}/people/regression-builder`);
			await page.getByRole("heading", { name: "Regression Builder" }).waitFor();
			await page.getByText("Open to work", { exact: true }).waitFor();
			await page
				.getByRole("link", {
					name: "Regression Portfolio Project",
					exact: true,
				})
				.waitFor();
		}
	);

	flow(
		"filters projects and follows a project through its public profile",
		async () => {
			state.publicProfile = {
				...seedPublicProfile,
				skills: [...seedPublicProfile.skills],
			};
			state.portfolioProjects = [
				{ ...seedShowcaseProject, tags: [...seedShowcaseProject.tags] },
				{
					...seedSecondShowcaseProject,
					tags: [...seedSecondShowcaseProject.tags],
				},
			];
			const page = await pageForRole("user");
			await page.goto(`${webUrl}/projects`, { waitUntil: "domcontentloaded" });
			const projectSearchForm = page.locator('form[action="/projects"]');
			await page.getByRole("heading", { name: "Made by builders." }).waitFor();
			await page
				.getByRole("link", {
					name: seedShowcaseProject.title,
					exact: true,
				})
				.waitFor();
			await page
				.getByRole("link", {
					name: seedSecondShowcaseProject.title,
					exact: true,
				})
				.waitFor();

			await page.getByLabel("Filter by project type").selectOption("website");
			await projectSearchForm
				.getByRole("button", { name: "Search", exact: true })
				.click();
			await page
				.getByRole("link", {
					name: seedShowcaseProject.title,
					exact: true,
				})
				.waitFor();
			await page
				.getByRole("link", {
					name: seedSecondShowcaseProject.title,
					exact: true,
				})
				.waitFor({ state: "hidden" });
			await page.getByRole("link", { name: "AI", exact: true }).first().click();
			await page.waitForURL(
				(currentUrl) =>
					new URL(currentUrl.href).searchParams.get("category") === "AI"
			);
			await page
				.getByRole("link", {
					name: seedShowcaseProject.title,
					exact: true,
				})
				.waitFor();
			await page
				.getByRole("link", {
					name: seedSecondShowcaseProject.title,
					exact: true,
				})
				.waitFor({ state: "hidden" });

			await page
				.getByRole("link", {
					name: `View ${seedShowcaseProject.title} project`,
				})
				.click();
			await page.waitForURL(`${webUrl}/projects/${seedShowcaseProject.id}`);
			await page
				.getByRole("heading", { name: seedShowcaseProject.title })
				.waitFor();
			await page.getByText(seedShowcaseProject.description).waitFor();
			assert.equal(
				await page
					.getByRole("link", { name: "Visit live project" })
					.getAttribute("href"),
				seedShowcaseProject.demoUrl
			);
			assert.equal(
				await page
					.getByRole("link", { name: "View source" })
					.getAttribute("href"),
				seedShowcaseProject.sourceUrl
			);

			await page.getByRole("link", { name: "See their other work" }).click();
			await page.waitForURL(`${webUrl}/people/${seedPublicProfile.handle}`);
			await page
				.getByRole("heading", { name: seedPublicProfile.displayName })
				.waitFor();
			await page
				.getByRole("link", {
					name: seedShowcaseProject.title,
					exact: true,
				})
				.waitFor();
			assert.equal(
				state.apiCalls.includes(
					`GET /api/community/projects/${seedShowcaseProject.id}`
				),
				true
			);
		}
	);

	flow("filters talent by skills, availability, and search", async () => {
		const page = await pageForRole("user");
		await page.goto(`${webUrl}/talent`, { waitUntil: "domcontentloaded" });
		const talentSearchForm = page.locator('form[action="/talent"]');
		await page
			.getByRole("heading", { name: "Find the person behind the work." })
			.waitFor();
		await page.getByText("Regression Builder", { exact: true }).waitFor();
		await page.getByText("Design Builder", { exact: true }).waitFor();

		await page.getByRole("link", { name: "AI", exact: true }).click();
		await page.waitForURL(
			(currentUrl) =>
				new URL(currentUrl.href).searchParams.get("skill") === "AI"
		);
		await page.getByRole("heading", { name: "AI builders" }).waitFor();
		await page.getByText("Regression Builder", { exact: true }).waitFor();
		await page
			.getByText("Design Builder", { exact: true })
			.waitFor({ state: "hidden" });

		await page.getByLabel("Open to work").check();
		await talentSearchForm
			.getByRole("button", { name: "Search", exact: true })
			.click();
		await page.waitForURL(
			(currentUrl) =>
				new URL(currentUrl.href).searchParams.get("openToWork") === "true"
		);
		await page.getByText("Regression Builder", { exact: true }).waitFor();
		await page
			.getByRole("article")
			.filter({ hasText: "Regression Builder" })
			.getByText("Open to work", { exact: true })
			.waitFor();
		await page.getByLabel("Search builders").fill("TypeScript");
		await talentSearchForm
			.getByRole("button", { name: "Search", exact: true })
			.click();
		await page.waitForURL(
			(currentUrl) =>
				new URL(currentUrl.href).searchParams.get("q") === "TypeScript"
		);
		await page.getByText("Regression Builder", { exact: true }).waitFor();
		assert.equal(
			state.apiCalls.some(
				(call) =>
					call.includes("GET /api/community/talent?") &&
					call.includes("skill=AI") &&
					call.includes("openToWork=true") &&
					call.includes("q=TypeScript")
			),
			true
		);
	});

	flow(
		"hosts a community event and sees it in the public calendar",
		async () => {
			state.publicProfile = {
				...seedPublicProfile,
				skills: [...seedPublicProfile.skills],
			};
			const page = await pageForRole("user");
			await page.goto(`${webUrl}/events?host=true`, {
				waitUntil: "domcontentloaded",
			});
			await page
				.getByRole("heading", { name: "Host something worth building for" })
				.waitFor();
			await page.getByLabel("Event name").fill("Hosted Regression Meetup");
			await page.getByLabel("Format").selectOption("meetup");
			await page.getByLabel("Starts").fill("2030-10-01T10:00");
			await page.getByLabel("Ends").fill("2030-10-01T12:00");
			await page.getByLabel("Where").selectOption("in-person");
			await page.getByLabel("Location").fill("Singapore");
			await page.getByLabel("Prize (optional)").fill("Community credits");
			await page
				.getByLabel("Registration link (optional)")
				.fill("https://events.example.test/register");
			await page
				.getByLabel("What will people do?")
				.fill("Build together and share what you learn.");
			await page.getByLabel("Topics").fill("AI, community");
			await page.getByRole("button", { name: "Publish event" }).click();
			await waitForMockState(
				"the hosted event to persist",
				() => state.communityEvents[0]?.title === "Hosted Regression Meetup"
			);
			await page
				.getByRole("heading", { name: "Host something worth building for" })
				.waitFor({ state: "hidden" });
			assert.deepEqual(
				{
					description: state.communityEvents[0]?.description,
					location: state.communityEvents[0]?.location,
					mode: state.communityEvents[0]?.mode,
					organizer: state.communityEvents[0]?.organizer,
					prize: state.communityEvents[0]?.prize,
					registrationUrl: state.communityEvents[0]?.registrationUrl,
					tags: state.communityEvents[0]?.tags,
					title: state.communityEvents[0]?.title,
					type: state.communityEvents[0]?.type,
				},
				{
					description: "Build together and share what you learn.",
					location: "Singapore",
					mode: "in-person",
					organizer: {
						handle: seedPublicProfile.handle,
						name: seedPublicProfile.displayName,
					},
					prize: "Community credits",
					registrationUrl: "https://events.example.test/register",
					tags: ["AI", "community"],
					title: "Hosted Regression Meetup",
					type: "meetup",
				}
			);
			await page
				.getByText("Hosted Regression Meetup", { exact: true })
				.waitFor();
			await page.reload({ waitUntil: "domcontentloaded" });
			await page.waitForLoadState("networkidle");
			await page
				.getByText("Hosted Regression Meetup", { exact: true })
				.waitFor();
			await page
				.getByRole("link", { name: "Hosted Regression Meetup" })
				.click();
			await page.waitForURL(
				`${webUrl}/events/hosted-event-${state.communityEvents.length}`
			);
			await page
				.getByRole("heading", { name: "Hosted Regression Meetup" })
				.waitFor();
			assert.equal(state.apiCalls.includes("POST /api/community/events"), true);
		}
	);

	flow(
		"requires a public builder profile before hosting an event",
		async () => {
			state.publicProfile = null;
			const page = await pageForRole("user");
			await page.goto(`${webUrl}/events?host=true`, {
				waitUntil: "domcontentloaded",
			});
			await page.getByLabel("Event name").fill("Profile-gated Event");
			await page.getByLabel("Starts").fill("2030-10-02T10:00");
			await page.getByLabel("Ends").fill("2030-10-02T12:00");
			await page
				.getByLabel("What will people do?")
				.fill("A profile-gated community event.");
			await page.getByRole("button", { name: "Publish event" }).click();
			await page.waitForURL(`${webUrl}/portfolio`);
			await page
				.getByRole("heading", { name: "A home for what you make." })
				.waitFor();
			assert.equal(state.apiCalls.includes("POST /api/community/events"), true);
			assert.equal(
				state.communityEvents.some(
					(event) => event.title === "Profile-gated Event"
				),
				false
			);
		}
	);

	flow(
		"publishes a community update, reacts to it, and posts a reply",
		async () => {
			state.publicProfile = {
				accountType: "builder",
				bio: "A browser fixture builder.",
				displayName: "Regression Builder",
				handle: "regression-builder",
				headline: "Building tools that ship",
				isPublic: true,
				location: "Singapore",
				openToWork: false,
				projectCount: 0,
				skills: ["TypeScript"],
				websiteUrl: "https://portfolio.example.test",
			};
			const page = await pageForRole("user");
			await page.goto(`${webUrl}/`, { waitUntil: "domcontentloaded" });
			await page.waitForLoadState("networkidle");
			await page
				.getByLabel("Write a build update")
				.fill("Regression build update");
			await page.getByLabel("Update type").selectOption("discussion");
			await page.getByLabel("Tags separated by commas").fill("AI, regression");
			await page.getByRole("button", { name: "Post update" }).click();
			await waitForMockState(
				"the community post to persist",
				() => state.communityPosts.length === 1
			);
			assert.deepEqual(
				{
					body: state.communityPosts[0]?.body,
					tags: state.communityPosts[0]?.tags,
					type: state.communityPosts[0]?.type,
				},
				{
					body: "Regression build update",
					tags: ["AI", "regression"],
					type: "discussion",
				}
			);
			await page
				.getByText("Regression build update", { exact: true })
				.waitFor();

			await page.getByRole("button", { name: "0 likes" }).click();
			await waitForMockState(
				"the post reaction to persist",
				() =>
					state.communityPosts[0]?.liked === true &&
					state.communityPosts[0]?.likeCount === 1
			);
			await page
				.getByRole("button", { name: "1 likes", pressed: true })
				.waitFor();

			await page.getByRole("button", { name: "0 replies" }).click();
			await page
				.getByPlaceholder("Add something useful...")
				.fill("Useful reply");
			await page.getByRole("button", { name: "Post reply" }).click();
			await waitForMockState(
				"the post reply to persist",
				() => state.communityPosts[0]?.commentCount === 1
			);
			await waitForText(page, "Useful reply");
			assert.equal(state.communityPosts[0]?.comments[0]?.body, "Useful reply");

			await page.reload({ waitUntil: "domcontentloaded" });
			await page.waitForLoadState("networkidle");
			await page
				.getByText("Regression build update", { exact: true })
				.waitFor();
			await page.getByRole("button", { name: "1 replies" }).click();
			await waitForText(page, "Useful reply");
		}
	);
}
