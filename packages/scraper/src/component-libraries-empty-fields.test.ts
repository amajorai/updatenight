import { expect, it, mock } from "bun:test";

const URL_OF_INDEX = "https://example.com/docs/components";

const job = {
	completedAt: undefined as Date | undefined,
	errors: [] as string[],
	extractedCount: 0,
	inputSize: 1,
	save: () => Promise.resolve(),
	status: "queued",
};

mock.module("@updatenight/db", () => ({
	Entry: {},
	RawSource: {
		// As the database gives back a homepage and a repository left empty.
		findById: () =>
			Promise.resolve({
				rawPayload: { homepageUrl: null, name: "Example UI", repoUrl: null },
				url: URL_OF_INDEX,
			}),
	},
	ScrapeJob: { findById: () => Promise.resolve(job) },
}));

const { runComponentLibraryImport } = await import("./component-libraries.ts");

it("reads the index of a library without a homepage and a repository", async () => {
	const fetchPublicHtml = mock((_url: string) =>
		Promise.reject(new Error("the website is away"))
	);

	await runComponentLibraryImport("job", "source", { fetchPublicHtml });

	expect(fetchPublicHtml).toHaveBeenCalledWith(URL_OF_INDEX);
	expect(job.status).toBe("failed");
	expect(job.errors).toEqual(["the website is away"]);
});
