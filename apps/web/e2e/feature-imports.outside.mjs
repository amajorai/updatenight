/** GitHub and the websites a member imports from (feature-imports.scenes.mjs). */

import { todoGithub } from "./feature-todos.github.mjs";

const GITHUB_ID = "4100170";
const LONG_WORDS =
	"Reads very long logs from many machines at once, puts them in order, says in plain words what went wrong and which change most likely did it";

const json = (body, status = 200, headers = {}) =>
	new Response(JSON.stringify(body), {
		headers: { "content-type": "application/json", ...headers },
		status,
	});

const page = (title, description) =>
	new Response(
		`<!doctype html><title>${title}</title><meta name="description" content="${description}">`,
		{ headers: { "content-type": "text/html; charset=utf-8" } }
	);

const users = {
	"gil-harbour": {
		bio: "Small tools for long nights",
		blog: "gil-harbour.example",
		html_url: "https://github.com/gil-harbour",
		location: "Porto, Portugal",
		login: "gil-harbour",
		name: "Gil Harbour",
	},
	"nina-lantern": {
		bio: `Makes small readers for long logs. ${LONG_WORDS}, and writes about what she learns on the way.`,
		blog: "https://nina-lantern.example",
		html_url: "https://github.com/nina-lantern",
		location: "Osaka, Japan",
		login: "nina-lantern",
		name: "Nina Lantern",
	},
};

const repo = (name, more = {}) => ({
	archived: false,
	description: `${name} does one small thing well`,
	fork: false,
	homepage: "",
	html_url: `https://github.com/gil-harbour/${name}`,
	language: "TypeScript",
	license: { key: "mit" },
	name,
	private: false,
	stargazers_count: 1,
	topics: ["agents"],
	...more,
});

const repos = [
	repo("harbour-log-reader", { stargazers_count: 90 }),
	repo("a-very-long-repository-name-that-goes-on-and-on-until-it-wraps", {
		description: `${LONG_WORDS}. ${LONG_WORDS}.`,
		language: "Rust",
		stargazers_count: 70,
	}),
	repo("no-words-yet", { description: null, stargazers_count: 50 }),
	repo("tide-times", { homepage: "https://tide-times.example" }),
	repo("someone-elses", { fork: true, stargazers_count: 900 }),
	repo("put-away", { archived: true, stargazers_count: 800 }),
];

function github(request) {
	const { pathname } = new URL(request.url);
	if (pathname === `/user/${GITHUB_ID}`) {
		return json(users["gil-harbour"]);
	}
	if (pathname === "/users/gil-harbour/repos") {
		return json(repos);
	}
	const name = pathname.replace("/users/", "");
	if (name === "busy-hour") {
		// GitHub says so in this header; a 403 without it is a refusal.
		return json({ message: "API rate limit exceeded" }, 403, {
			"x-ratelimit-remaining": "0",
		});
	}
	return users[name] ? json(users[name]) : json({ message: "Not Found" }, 404);
}

/** A plain picture in a colour of its own, for logos and avatars. */
function picture(request) {
	const hue = [...request.url].reduce(
		(sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 360,
		7
	);
	return new Response(
		`<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><rect width="96" height="96" fill="hsl(${hue} 55% 80%)"/><circle cx="48" cy="48" r="22" fill="hsl(${hue} 55% 35%)"/></svg>`,
		{ headers: { "content-type": "image/svg+xml" } }
	);
}

export { GITHUB_ID };

export const answers = {
	"api.dicebear.com": picture,
	"api.github.com": async (request) =>
		(await todoGithub(request)) ?? github(request),
	"avatars.githubusercontent.com": picture,
	"github.com": picture,
	"lena-links.example": () =>
		page("Lena Links", "Notes on small tools and the people who use them."),
	"paper-boat.example": () => page("Paper Boat", LONG_WORDS),
	"refuses-readers.example": () => new Response("No", { status: 403 }),
};
