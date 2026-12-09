import {
	configuredSocialProviderIds,
	socialProviderEnvironment,
} from "@updatenight/auth/social-providers";
import { Hono } from "hono";

const signInProviders = new Hono();

// Public and the same for everybody: the social sign-in providers this server
// registers right now, such as ["github"]. The login and signup pages show a
// provider's button only when it is listed, so a button never ends in
// "Provider not found". Provider ids only: no client id, secret or setting
// name leaves this route.
signInProviders.get("/", (c) => {
	c.header("Cache-Control", "public, max-age=300");
	const settings = {
		GITHUB_CLIENT_ID: process.env.GITHUB_CLIENT_ID,
		GITHUB_CLIENT_SECRET: process.env.GITHUB_CLIENT_SECRET,
		GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
		GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET,
	};
	return c.json({
		providers: configuredSocialProviderIds(socialProviderEnvironment(settings)),
	});
});

export { signInProviders };
