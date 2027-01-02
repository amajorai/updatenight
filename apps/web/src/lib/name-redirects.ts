/**
 * Addresses with no page of their own that people reach anyway, and the page
 * each one means (next.config redirects). A list a page sits under: /people
 * over /people/<handle>, /posts over /posts/<id>, /articles over
 * /articles/<id>, /org over /org/<slug>, /settings over /settings/organizations. And the names of a place where its
 * address says something else: Challenges live at /events, People at
 * /talent, Saved at /library, and careers are the job posts at /jobs. Without these they were 404s. And /dashboard,
 * the old signed-in start page: home is the start page now, and the plan
 * is managed on /account.
 */
export const NAME_REDIRECTS: readonly {
	destination: string;
	permanent: true;
	source: string;
}[] = [
	{ source: "/people", destination: "/talent", permanent: true },
	{ source: "/posts", destination: "/", permanent: true },
	{ source: "/articles", destination: "/", permanent: true },
	{ source: "/org", destination: "/settings/organizations", permanent: true },
	{ source: "/settings", destination: "/account", permanent: true },
	{ source: "/challenges", destination: "/events", permanent: true },
	{ source: "/saved", destination: "/library", permanent: true },
	{ source: "/careers", destination: "/jobs", permanent: true },
	{ source: "/sign-in", destination: "/login", permanent: true },
	{ source: "/sign-up", destination: "/signup", permanent: true },
	{ source: "/dashboard", destination: "/", permanent: true },
];
