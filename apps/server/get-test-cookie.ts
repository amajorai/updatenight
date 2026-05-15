// Temporary test script - delete after use
import { auth } from "@updatenight/auth";

const TEST_EMAIL = "playwright.test.admin@gmail.com";
const TEST_PASS = "TestAdmin123!";
const TEST_NAME = "Playwright Test Admin";

let sessionCookie = "";
let userId = "";

// Try sign up first
try {
	const r = (await auth.api.signUpEmail({
		body: { email: TEST_EMAIL, password: TEST_PASS, name: TEST_NAME },
		asResponse: true,
	})) as Response;
	sessionCookie = r.headers.get("set-cookie") ?? "";
	const body = await r.json();
	userId = body?.user?.id ?? "";
	console.log("Signed up, userId:", userId);
} catch {
	// Try sign in if user exists
	try {
		const r = (await auth.api.signInEmail({
			body: { email: TEST_EMAIL, password: TEST_PASS },
			asResponse: true,
		})) as Response;
		sessionCookie = r.headers.get("set-cookie") ?? "";
		const body = await r.json();
		userId = body?.user?.id ?? "";
		console.log("Signed in, userId:", userId);
	} catch (e2) {
		console.log(
			"Sign in error:",
			e2 instanceof Error ? e2.message : String(e2)
		);
	}
}

console.log("Set-Cookie header:", sessionCookie);

// Set user as admin if we got an ID
if (userId) {
	const { client } = await import("@updatenight/db");
	const db = client.db();
	await db
		.collection("user")
		.updateOne({ id: userId }, { $set: { role: "admin" } });
	console.log("Set role to admin for userId:", userId);
}
