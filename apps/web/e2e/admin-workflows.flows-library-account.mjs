// Component, library, usage, account profile and sign-in flows.

import assert from "node:assert/strict";
import {
	COMPONENT_LIBRARY_LINK_NAME,
	UPDATE_REQUEST_SUCCESS_TEXT,
	USAGE_RESET_DESCRIPTION,
} from "./admin-workflows.constants.mjs";
import { flow, pageForRole, webUrl } from "./admin-workflows.fixture.mjs";
import { waitForMockState } from "./admin-workflows.page-helpers.mjs";
import {
	seedAccountUsage,
	seedComponent,
	seedComponentLibrary,
} from "./admin-workflows.seeds.mjs";
import { state } from "./admin-workflows.state.mjs";

// The page may name the component in the button's label, or not.
const SAVE_COMPONENT = new RegExp(`^Save( ${seedComponent.name})?$`);

export function registerLibraryAccountFlows() {
	flow(
		"browses a component preview, saves it, and builds a stack prompt",
		async () => {
			state.saves = [];
			state.collections = [];
			const page = await pageForRole("user");
			await page.goto(`${webUrl}/libraries`, {
				waitUntil: "domcontentloaded",
			});
			await page
				.getByRole("heading", { exact: true, name: "Components" })
				.waitFor();
			await page
				.getByRole("link", { name: COMPONENT_LIBRARY_LINK_NAME })
				.click();
			await page.waitForURL(`${webUrl}/libraries/${seedComponentLibrary.slug}`);
			await page
				.getByRole("heading", { name: seedComponentLibrary.name })
				.waitFor();

			const componentCard = page
				.getByRole("article")
				.filter({ hasText: seedComponent.name });
			const gallerySwitch = componentCard.getByRole("switch", {
				name: "Email notifications",
			});
			assert.equal(await gallerySwitch.isChecked(), true);
			await gallerySwitch.click();
			assert.equal(await gallerySwitch.isChecked(), false);
			await componentCard.getByRole("button", { name: "Add to stack" }).click();
			await page.getByRole("link", { name: "Your stack, 1 item" }).waitFor();

			await componentCard
				.getByRole("link", { name: seedComponent.name, exact: true })
				.click();
			await page.waitForURL(
				`${webUrl}/libraries/${seedComponentLibrary.slug}/${seedComponent.componentSlug}`
			);
			await page.getByRole("heading", { name: seedComponent.name }).waitFor();
			await page
				.getByText(seedComponent.description, { exact: true })
				.waitFor();
			const detailSwitch = page.getByRole("switch", {
				name: "Email notifications",
			});
			assert.equal(await detailSwitch.isChecked(), true);
			await detailSwitch.click();
			assert.equal(await detailSwitch.isChecked(), false);
			assert.equal(
				await page
					.getByRole("link", { name: "Visit library" })
					.getAttribute("href"),
				"https://ui.example.test/components/notifications?ref=updatenight"
			);
			assert.equal(
				await page.getByRole("link", { name: "Source" }).getAttribute("href"),
				"https://github.com/example/ui-library/tree/main/notifications?ref=updatenight"
			);
			assert.equal(
				await page.getByRole("link", { name: "Docs" }).getAttribute("href"),
				"https://ui.example.test/docs/notifications?ref=updatenight"
			);

			await page.getByRole("button", { name: SAVE_COMPONENT }).click();
			await page.getByText("Added to Saved", { exact: true }).waitFor();
			await waitForMockState("the component save to persist", () =>
				state.saves.some((save) => save.entryId._id === seedComponent._id)
			);
			assert.equal(state.apiCalls.includes("POST /api/library/saves"), true);
			const savePopover = page.getByRole("dialog");
			await savePopover.waitFor({ state: "visible" });
			await savePopover.evaluate(async (popover) => {
				await Promise.all(
					popover
						.getAnimations({ subtree: true })
						.map((animation) => animation.finished.catch(() => undefined))
				);
			});
			await page.screenshot({
				path: "verification/component-detail-save-popover.png",
			});
			await page.getByRole("button", { name: "Remove from Saved" }).click();
			await waitForMockState(
				"the component unsave to persist",
				() => state.saves.length === 0
			);
			assert.equal(
				state.apiCalls.includes("DELETE /api/library/saves/save-1"),
				true
			);

			await page.getByRole("link", { name: "Your stack, 1 item" }).click();
			await page.waitForURL(`${webUrl}/stacks/yours`);
			const cartItems = page.getByRole("region", { name: "Your stack items" });
			const cartItem = cartItems
				.getByRole("article")
				.filter({ hasText: seedComponent.name });
			await cartItem
				.getByRole("link", { name: seedComponent.name, exact: true })
				.waitFor();
			await cartItem.getByText("Component", { exact: true }).waitFor();
			await cartItem
				.getByRole("button", { name: "Note for your agent" })
				.click();
			const itemInstructions =
				"Keep the notification setting keyboard accessible.";
			await cartItem
				.getByLabel(`Note for your agent about ${seedComponent.name}`)
				.fill(itemInstructions);
			await page.getByRole("button", { name: "Preview prompt" }).click();
			const prompt = page.getByLabel("Prompt for your coding agent");
			assert.equal(
				(await prompt.inputValue()).includes(seedComponent.name),
				true
			);
			assert.equal(
				(await prompt.inputValue()).includes(itemInstructions),
				true
			);
		}
	);

	flow(
		"saves, shows, and removes a catalog entry from the library",
		async () => {
			state.saves = [];
			state.collections = [];
			const page = await pageForRole("user");
			await page.goto(`${webUrl}/tools/example-tool`, {
				waitUntil: "domcontentloaded",
			});
			await page.waitForLoadState("networkidle");
			await page.getByRole("heading", { name: "Example tool" }).waitFor();
			await page.getByRole("button", { name: "Request update" }).click();
			const updateDialog = page.getByRole("dialog", {
				name: "Request an update",
			});
			await updateDialog
				.getByRole("button", { name: "Submit request" })
				.click();
			await updateDialog
				.getByText("Please select at least one reason.")
				.waitFor();
			await updateDialog
				.getByRole("checkbox", { name: "Wrong pricing" })
				.click();
			await updateDialog
				.locator("#update-comment")
				.fill("The current price has changed.");
			await updateDialog
				.getByRole("button", { name: "Submit request" })
				.click();
			await updateDialog.getByText(UPDATE_REQUEST_SUCCESS_TEXT).waitFor();
			assert.deepEqual(state.publicUpdateRequests[0], {
				comment: "The current price has changed.",
				entryKind: "tool",
				entrySlug: "example-tool",
				id: "public-update-1",
				reasons: ["wrong-pricing"],
			});
			await updateDialog.getByRole("button", { name: "Done" }).click();
			await updateDialog.waitFor({ state: "hidden" });

			await page.getByRole("button", { name: "Save Example tool" }).click();
			await page.getByText("Added to Saved", { exact: true }).waitFor();
			await waitForMockState("the catalog save to persist", () =>
				state.saves.some((save) => save.entryId._id === "entry-1")
			);
			assert.equal(state.apiCalls.includes("POST /api/library/saves"), true);

			await page.goto(`${webUrl}/library`, { waitUntil: "domcontentloaded" });
			await page.waitForLoadState("networkidle");
			await page
				.getByRole("link", { name: "Example tool", exact: true })
				.waitFor();

			await page.goto(`${webUrl}/tools/example-tool`, {
				waitUntil: "domcontentloaded",
			});
			await page.waitForLoadState("networkidle");
			await page
				.getByRole("button", { name: "Example tool saved, open options" })
				.click();
			await page.getByRole("button", { name: "Remove from Saved" }).click();
			await waitForMockState(
				"the catalog unsave to persist",
				() => state.saves.length === 0
			);
			assert.equal(
				state.apiCalls.includes("DELETE /api/library/saves/save-1"),
				true
			);

			await page.goto(`${webUrl}/library`, { waitUntil: "domcontentloaded" });
			await page.getByText("Nothing saved yet", { exact: true }).waitFor();
		}
	);

	flow(
		"renders subscription usage and routes free users to pricing",
		async () => {
			state.subscriptionTier = "free";
			state.accountUsage = { ...seedAccountUsage };
			const page = await pageForRole("user");
			await page.goto(`${webUrl}/account`, { waitUntil: "domcontentloaded" });
			await page.waitForLoadState("networkidle");
			await page.getByRole("heading", { name: "Account" }).waitFor();
			await page.getByText("free", { exact: true }).waitFor();
			await page
				.getByText("300 searches/day · 5 AI chats/week", { exact: true })
				.waitFor();
			await page.getByText("Heavy usage", { exact: true }).waitFor();
			await page.getByText(USAGE_RESET_DESCRIPTION).waitFor();
			assert.equal(
				state.apiCalls.includes("GET /api/billing/subscription"),
				true
			);
			assert.equal(state.apiCalls.includes("GET /api/billing/usage"), true);

			await page.getByRole("link", { name: "Upgrade", exact: true }).click();
			await page.waitForURL(`${webUrl}/pricing`);
			await page
				.getByRole("heading", { name: "Start free. Upgrade when it clicks." })
				.waitFor();

			state.subscriptionTier = "pro";
			await page.goto(`${webUrl}/account`, { waitUntil: "domcontentloaded" });
			await page.waitForLoadState("networkidle");
			await page.getByText("pro", { exact: true }).waitFor();
			await page.getByRole("link", { name: "Upgrade", exact: true }).waitFor({
				state: "hidden",
			});
			await page.getByText("Heavy usage", { exact: true }).waitFor();
		}
	);

	flow("updates account profile details and manages the avatar", async () => {
		const page = await pageForRole("user");
		await page.goto(`${webUrl}/account`, { waitUntil: "domcontentloaded" });
		await page.waitForLoadState("networkidle");
		await page.getByRole("heading", { name: "Account" }).waitFor();
		await page
			.getByRole("button", { name: "Edit profile", exact: true })
			.click();
		await page.locator("#account-name").fill("Regression Builder");
		await page.locator("#account-username").fill("Regression_Handle");
		await page.getByRole("button", { name: "Save", exact: true }).click();
		await page.getByText("Regression Builder", { exact: true }).waitFor();
		await page.getByText("@regression_handle", { exact: true }).waitFor();
		await waitForMockState(
			"account name and username updates to persist",
			() =>
				state.profile.name === "Regression Builder" &&
				state.profile.username === "regression_handle"
		);

		const [fileChooser] = await Promise.all([
			page.waitForEvent("filechooser"),
			page.getByRole("button", { name: "Change photo", exact: true }).click(),
		]);
		await fileChooser.setFiles({
			buffer: Buffer.from("e2e avatar image"),
			mimeType: "image/png",
			name: "avatar.png",
		});
		await waitForMockState("the avatar upload to persist", () =>
			Boolean(state.profile.image)
		);
		await page
			.locator('img[alt="Regression Builder"]')
			.waitFor({ state: "visible" });
		assert.equal(
			await page.locator('img[alt="Regression Builder"]').getAttribute("src"),
			state.profile.image
		);

		await page
			.getByRole("button", { name: "Remove photo", exact: true })
			.click();
		await waitForMockState(
			"the avatar removal to persist",
			() => state.profile.image === null
		);
		assert.equal(state.apiCalls.includes("DELETE /api/profile/avatar"), true);
		await page.waitForFunction(() =>
			document
				.querySelector('img[alt="Regression Builder"]')
				?.getAttribute("src")
				?.startsWith("https://api.dicebear.com/")
		);
		assert.equal(
			await page
				.locator('img[alt="Regression Builder"]')
				.getAttribute("src")
				.then((src) => src?.startsWith("https://api.dicebear.com/")),
			true
		);
	});

	flow(
		"creates an account, handles invalid credentials, and signs in safely",
		async () => {
			const signup = await pageForRole(undefined);
			await signup.goto(`${webUrl}/signup?redirect=%2Flibrary`, {
				waitUntil: "domcontentloaded",
			});
			await signup.waitForLoadState("networkidle");
			await signup.getByRole("heading", { name: "Create account" }).waitFor();
			await signup.getByPlaceholder("Full name").fill("E2E Builder");
			await signup.getByPlaceholder("yourhandle").fill("Regression_Handle");
			await signup.getByPlaceholder("Email").fill("new-builder@example.test");
			await signup.getByPlaceholder("Password").fill("signup-password-123");
			await signup.getByRole("button", { name: "Create account" }).click();
			await signup.waitForURL(`${webUrl}/library`);
			await signup.getByRole("heading", { level: 1, name: "Saved" }).waitFor();
			await signup
				.getByRole("link", { name: "Example tool", exact: true })
				.waitFor();
			assert.deepEqual(state.authUser, {
				email: "new-builder@example.test",
				id: "created-account",
				name: "E2E Builder",
				username: "regression_handle",
			});
			assert.equal(state.authCalls[0]?.path, "/api/auth/sign-up/email");

			const login = await pageForRole(undefined);
			await login.goto(`${webUrl}/login?redirect=%2Faccount`, {
				waitUntil: "domcontentloaded",
			});
			await login.waitForLoadState("networkidle");
			await login.getByRole("heading", { name: "Welcome back" }).waitFor();
			await login.getByPlaceholder("Email").fill("returning@example.test");
			await login.getByPlaceholder("Password").fill("wrong-password-123");
			await login
				.getByRole("main")
				.getByRole("button", { name: "Sign in", exact: true })
				.click();
			await login
				.getByText("Invalid email or password", { exact: true })
				.first()
				.waitFor();
			assert.equal(state.authCalls[1]?.path, "/api/auth/sign-in/email");

			await login.getByPlaceholder("Password").fill("valid-password-123");
			await login
				.getByRole("main")
				.getByRole("button", { name: "Sign in", exact: true })
				.click();
			await login.waitForURL(`${webUrl}/account`);
			await login.getByRole("heading", { name: "Account" }).waitFor();
			assert.equal(state.authCalls.length, 3);
			assert.equal(state.authCalls[2]?.email, "returning@example.test");
			assert.equal(state.authUser?.name, "Returning Builder");
		}
	);

	flow("handles GitHub OAuth errors from sign-in and sign-up", async () => {
		const page = await pageForRole(undefined);
		const socialRequests = [];
		await page.route("**/api/auth/sign-in/social", async (route) => {
			const request = route.request();
			const origin = (await request.headerValue("origin")) ?? "null";
			if (request.method() === "OPTIONS") {
				await route.fulfill({
					headers: {
						"Access-Control-Allow-Credentials": "true",
						"Access-Control-Allow-Headers": "content-type",
						"Access-Control-Allow-Methods": "POST, OPTIONS",
						"Access-Control-Allow-Origin": origin,
						Vary: "Origin",
					},
					status: 204,
				});
				return;
			}
			socialRequests.push(request.postDataJSON());
			await route.fulfill({
				body: JSON.stringify({
					code: "SOCIAL_PROVIDER_NOT_CONFIGURED",
					message: "GitHub OAuth is unavailable in this environment.",
				}),
				contentType: "application/json",
				headers: {
					"Access-Control-Allow-Credentials": "true",
					"Access-Control-Allow-Origin": origin,
					Vary: "Origin",
				},
				status: 400,
			});
		});

		await page.goto(`${webUrl}/login?redirect=%2Fportfolio`, {
			waitUntil: "domcontentloaded",
		});
		const loginButton = page.getByTestId("github-oauth-button");
		await loginButton.waitFor();
		await loginButton.dblclick();
		const loginError = page.getByText(
			"GitHub OAuth is unavailable in this environment.",
			{ exact: true }
		);
		await loginError.first().waitFor();
		assert.equal(socialRequests.length, 1);
		assert.equal(socialRequests[0]?.provider, "github");
		assert.equal(socialRequests[0]?.callbackURL, `${webUrl}/portfolio`);
		assert.equal(
			socialRequests[0]?.errorCallbackURL,
			`${webUrl}/login?redirect=%2Fportfolio`
		);
		await loginButton
			.getByText("Continue with GitHub", { exact: true })
			.waitFor();
		assert.equal(await loginButton.isDisabled(), false);

		await page.goto(`${webUrl}/signup?redirect=%2Fportfolio`, {
			waitUntil: "domcontentloaded",
		});
		const signupButton = page.getByTestId("github-oauth-button");
		await signupButton.waitFor();
		await signupButton.dblclick();
		const signupError = page.getByText(
			"GitHub OAuth is unavailable in this environment.",
			{ exact: true }
		);
		await signupError.first().waitFor();
		assert.equal(socialRequests.length, 2);
		assert.equal(socialRequests[1]?.provider, "github");
		assert.equal(socialRequests[1]?.callbackURL, `${webUrl}/portfolio`);
		assert.equal(
			socialRequests[1]?.errorCallbackURL,
			`${webUrl}/signup?redirect=%2Fportfolio`
		);
		await signupButton
			.getByText("Continue with GitHub", { exact: true })
			.waitFor();
		assert.equal(await signupButton.isDisabled(), false);
	});
}
