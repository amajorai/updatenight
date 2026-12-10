import { describe, expect, it } from "bun:test";

import {
  createRepoLoader,
  fetchGithubRepo,
  formatStarCount,
  GITHUB_STARS_RETRY_MS,
  type GithubRepoState,
  githubLabel,
  githubSourceUrl,
  parseStarCount,
} from "./github";

function answer(status: number, body: unknown): typeof fetch {
  return (async () =>
    new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;
}

describe("parseStarCount", () => {
  it("reads the count of a repository response", () => {
    expect(parseStarCount({ stargazers_count: 12 })).toBe(12);
    expect(parseStarCount({ stargazers_count: 0 })).toBe(0);
  });

  it("gives null for anything that is not a whole count", () => {
    expect(parseStarCount(null)).toBeNull();
    expect(parseStarCount("12")).toBeNull();
    expect(parseStarCount({})).toBeNull();
    expect(parseStarCount({ stargazers_count: "12" })).toBeNull();
    expect(parseStarCount({ stargazers_count: 1.5 })).toBeNull();
    expect(parseStarCount({ stargazers_count: -1 })).toBeNull();
  });
});

describe("formatStarCount", () => {
  it("shortens without rounding up", () => {
    expect(formatStarCount(847)).toBe("847");
    expect(formatStarCount(1000)).toBe("1k");
    expect(formatStarCount(1999)).toBe("1.9k");
    expect(formatStarCount(12_449)).toBe("12.4k");
    expect(formatStarCount(128_900)).toBe("128k");
    expect(formatStarCount(1_250_000)).toBe("1.2m");
  });
});

describe("fetchGithubRepo", () => {
  it("gives the star count of a public repository", async () => {
    expect(
      await fetchGithubRepo(answer(200, { stargazers_count: 47 })),
    ).toEqual({ stars: 47, visible: true });
  });

  it("says a repository that answers 404 is not open to visitors", async () => {
    expect(
      await fetchGithubRepo(answer(404, { message: "Not Found" })),
    ).toEqual({ visible: false });
  });

  it("gives null when GitHub limits the caller or answers with something else", async () => {
    expect(await fetchGithubRepo(answer(403, {}))).toBeNull();
    expect(await fetchGithubRepo(answer(500, {}))).toBeNull();
    expect(await fetchGithubRepo(answer(200, { name: "x" }))).toBeNull();
  });

  it("gives null instead of throwing when the request fails", async () => {
    const failing = (async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch;
    expect(await fetchGithubRepo(failing)).toBeNull();
  });
});

describe("createRepoLoader", () => {
  it("returns GitHub's answer", async () => {
    const state: GithubRepoState = { stars: 3, visible: true };
    expect(await createRepoLoader(async () => state)()).toEqual(state);
  });

  it("throws on no answer, then waits before it asks again", async () => {
    let time = 0;
    let calls = 0;
    const load = createRepoLoader(
      async () => {
        calls += 1;
        return calls === 1 ? null : { visible: false };
      },
      () => time,
    );

    await expect(load()).rejects.toThrow("no answer");
    await expect(load()).rejects.toThrow("waiting");
    expect(calls).toBe(1);

    time = GITHUB_STARS_RETRY_MS;
    expect(await load()).toEqual({ visible: false });
    expect(calls).toBe(2);
  });
});

describe("githubLabel", () => {
  it("counts in words a screen reader can say", () => {
    expect(githubLabel(0)).toBe("Update Night on GitHub, 0 stars");
    expect(githubLabel(1)).toBe("Update Night on GitHub, 1 star");
    expect(githubLabel(1234)).toBe("Update Night on GitHub, 1234 stars");
  });
});

describe("githubSourceUrl", () => {
  it("points at the page's file inside the docs app", () => {
    expect(githubSourceUrl("cli/index.mdx")).toBe(
      "https://github.com/amajorai/updatenight/blob/master/apps/fumadocs/content/docs/cli/index.mdx",
    );
  });
});
