import { afterEach, describe, expect, it } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildGitSha, gitShaFromCheckout, shortSha } from "./build-version.ts";

const A = "31b1847cfd90cc2df66810e41c6d39ba69884824";
const B = "97ec1b24aa90cc2df66810e41c6d39ba69884824";
const roots: string[] = [];

function checkout(files: Record<string, string>): string {
	const root = mkdtempSync(join(tmpdir(), "un-build-version-"));
	roots.push(root);
	for (const [path, text] of Object.entries(files)) {
		const full = join(root, ".git", path);
		mkdirSync(join(full, ".."), { recursive: true });
		writeFileSync(full, text);
	}
	return root;
}

afterEach(() => {
	for (const root of roots.splice(0)) {
		rmSync(root, { force: true, recursive: true });
	}
});

describe("the commit of a build", () => {
	it("reads a branch checkout, a packed ref and a detached head", () => {
		expect(
			gitShaFromCheckout(
				checkout({
					HEAD: "ref: refs/heads/master\n",
					"refs/heads/master": `${A}\n`,
				})
			)
		).toBe(A);
		expect(
			gitShaFromCheckout(
				checkout({
					HEAD: "ref: refs/heads/master\n",
					"packed-refs": `# pack-refs with: peeled\n${B} refs/heads/other\n${A} refs/heads/master\n`,
				})
			)
		).toBe(A);
		expect(gitShaFromCheckout(checkout({ HEAD: `${B}\n` }))).toBe(B);
	});

	it("is null with no checkout or a broken one", () => {
		expect(gitShaFromCheckout(checkout({}))).toBeNull();
		expect(
			gitShaFromCheckout(checkout({ HEAD: "ref: refs/heads/gone\n" }))
		).toBeNull();
		expect(
			gitShaFromCheckout(checkout({ HEAD: "ref: refs/../../etc/passwd\n" }))
		).toBeNull();
	});

	it("takes a commit the builder passes before the checkout", () => {
		const root = checkout({ HEAD: `${B}\n` });
		expect(buildGitSha(root, { GIT_SHA: A })).toBe(A);
		expect(buildGitSha(root, { SOURCE_COMMIT: A.toUpperCase() })).toBe(A);
		// Not a full commit id: ignored.
		expect(buildGitSha(root, { GIT_SHA: "main" })).toBe(B);
		expect(buildGitSha(checkout({}), {})).toBeNull();
	});

	it("shortens to 7 characters", () => {
		expect(shortSha(A)).toBe("31b1847");
		expect(shortSha(null)).toBeNull();
	});
});
