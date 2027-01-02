import { describe, expect, test } from "bun:test";
import type { SocialProviderId } from "@updatenight/auth/social-providers";
import { AuthFormLayout } from "@updatenight/ui/components/auth-form-layout";
import { renderToStaticMarkup } from "react-dom/server";
import { socialSignInUrls } from "@/src/hooks/use-social-sign-in";
import { SocialSignIn } from "./social-sign-in";

const draw = (providers: SocialProviderId[]) =>
	renderToStaticMarkup(
		<SocialSignIn
			errorPage="/signup"
			online
			providers={providers}
			returnPath="/"
		/>
	);

describe("the one-tap ways in", () => {
	test("show only what the server registers", () => {
		const github = draw(["github"]);
		expect(github).toContain("Continue with GitHub</button>");
		expect(github).not.toContain("Google");
		const google = draw(["google"]);
		expect(google).toContain("Continue with Google</button>");
		expect(google).not.toContain("GitHub");
		expect(draw([])).not.toContain("<button");
	});

	test("share one row, GitHub first, and still say what they do", () => {
		const both = draw(["google", "github"]);
		expect(both).toContain("grid-cols-2");
		expect(both).toContain('aria-label="Continue with GitHub"');
		expect(both).toContain('aria-label="Continue with Google"');
		expect(both.indexOf("github-oauth-button")).toBeLessThan(
			both.indexOf("google-oauth-button")
		);
	});

	test("stand above the email form", () => {
		const html = renderToStaticMarkup(
			<AuthFormLayout
				alternative={<button type="button">One tap</button>}
				header="Create account"
				onSubmit={() => undefined}
				pending={false}
				renderSwitchLink={(props) => <a href="/login" {...props} />}
				switchLabel="Sign in"
				switchPrompt="Have an account?"
			>
				<input placeholder="Email" />
			</AuthFormLayout>
		);
		expect(html.indexOf("One tap")).toBeGreaterThan(-1);
		expect(html.indexOf("One tap")).toBeLessThan(html.indexOf("<form"));
	});
});

describe("where a social sign-in leads", () => {
	const urls = (newAccountPath?: string) =>
		socialSignInUrls("https://updatenight.com", "google", {
			errorPage: "/signup",
			newAccountPath,
			returnPath: "/tools/decepticon?tab=a",
		});

	test("back to the page, and to the form with the page when it failed", () => {
		expect(urls()).toEqual({
			callbackURL: "https://updatenight.com/tools/decepticon?tab=a",
			errorCallbackURL:
				"https://updatenight.com/signup?redirect=%2Ftools%2Fdecepticon%3Ftab%3Da&via=google",
		});
	});

	test("a page with its own query comes back whole", () => {
		const page = "/confirm-email?token=a.b-c%2Bd%3D&from=mail";
		const { callbackURL, errorCallbackURL } = socialSignInUrls(
			"https://updatenight.com",
			"github",
			{ errorPage: "/login", returnPath: page }
		);
		expect(callbackURL).toBe(`https://updatenight.com${page}`);
		expect(new URL(errorCallbackURL).searchParams.get("redirect")).toBe(page);
	});

	test("a new account can go elsewhere first", () => {
		expect(urls("/onboarding").newUserCallbackURL).toBe(
			"https://updatenight.com/onboarding"
		);
	});
});
