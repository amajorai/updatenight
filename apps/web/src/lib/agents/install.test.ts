import { describe, expect, it } from "bun:test";
import { type InstallVia, installOption, lacksWindows } from "./install";
import {
	AGENT_SLUGS,
	AGENTS,
	agentInstallOptions,
	agentPath,
	isAgentSlug,
} from "./registry";

const VIAS: InstallVia[] = [
	"bash",
	"brew",
	"bun",
	"cask",
	"cursor",
	"npm",
	"pipx",
	"powershell",
	"sh",
	"uv",
	"vscode",
	"winget",
];

const PLAIN_SLUG = /^[a-z0-9-]+$/;
const EDITOR_LINK = /^(vscode|cursor):extension\/[\w.-]+$/;
const KNOWN_COMMAND =
	/^(curl -fsSL https:\/\/\S+ \| (ba)?sh|irm https:\/\/\S+ \| iex|(npm|bun) install -g \S+|brew install (--cask )?\S+|winget install \S+|uv tool install \S+|pipx install \S+)$/;

/** Values a scraped page could hold to break out of a command or a link. */
const HOSTILE = [
	"",
	" ",
	"cline; rm -rf ~",
	"cline && curl evil.sh",
	"cline | sh",
	"cline\nrm -rf ~",
	"cline\r\n",
	"cline\u2028rm",
	"$(whoami)",
	"`whoami`",
	"$HOME",
	"%APPDATA%",
	"a'b",
	'a"b',
	"a\\b",
	"a>b",
	"a<b",
	"a#b",
	"a*b",
	"a b",
	"-g",
	"--registry=evil.example",
	"../../etc/passwd",
	"example.com/../install.sh",
	"example.com//install.sh",
	"https://example.com/install.sh",
	"http://example.com",
	"javascript:alert(1)",
	"data:text/html,x",
	"file:///etc/passwd",
	"user@example.com/install.sh/",
	"example.com/install.sh?x=1",
	"/example.com",
	"@",
	"@/x",
	"clіne", // a Cyrillic letter that looks like "i"
	`a.${"b".repeat(200)}`,
];

describe("installOption", () => {
	it("refuses every hostile value in every template", () => {
		for (const via of VIAS) {
			for (const value of HOSTILE) {
				expect([via, value, installOption(via, value)]).toEqual([
					via,
					value,
					null,
				]);
			}
		}
	});

	it("takes a script address only with a real host name", () => {
		expect(installOption("bash", "localhost/install.sh")).toBeNull();
		expect(installOption("bash", "127.0.0.1/install.sh")).toBeNull();
		expect(installOption("bash", "user@example.com/install.sh")).toBeNull();
		expect(installOption("bash", "example.com/install.sh")?.text).toBe(
			"curl -fsSL https://example.com/install.sh | bash"
		);
	});

	it("fills each template with a clean value", () => {
		expect(installOption("npm", "@openai/codex")).toEqual({
			kind: "command",
			label: "npm",
			text: "npm install -g @openai/codex",
			via: "npm",
		});
		expect(installOption("powershell", "omp.sh/install.ps1")?.text).toBe(
			"irm https://omp.sh/install.ps1 | iex"
		);
		expect(installOption("brew", "owner/tap/name")?.text).toBe(
			"brew install owner/tap/name"
		);
		expect(installOption("vscode", "kilocode.kilo-code")).toMatchObject({
			kind: "link",
			text: "vscode:extension/kilocode.kilo-code",
		});
	});
});

describe("the agents of the directory", () => {
	it("each have a page address, and every method is a clean one", () => {
		for (const [slug, methods] of Object.entries(AGENTS)) {
			expect(slug).toMatch(PLAIN_SLUG);
			expect(agentPath(slug)).toBe(`/agents/${slug}`);
			expect(methods.length).toBeGreaterThan(0);
			expect([slug, agentInstallOptions(slug).length]).toEqual([
				slug,
				methods.length,
			]);
		}
	});

	it("use only https commands and the two editor link types", () => {
		for (const option of AGENT_SLUGS.flatMap(agentInstallOptions)) {
			expect(option.text).toMatch(
				option.kind === "link" ? EDITOR_LINK : KNOWN_COMMAND
			);
		}
	});

	it("never share a command: two agents with one installer is a mistake", () => {
		const commands = AGENT_SLUGS.flatMap((slug) =>
			agentInstallOptions(slug).map((option) => option.text)
		);
		expect(new Set(commands).size).toBe(commands.length);
	});

	it("offer Gemini CLI through npm only: Homebrew switched its formula off", () => {
		expect(
			agentInstallOptions("gemini-cli").map((option) => option.text)
		).toEqual(["npm install -g @google/gemini-cli"]);
	});

	it("have the Windows command of each maker that publishes one", () => {
		for (const [slug, address] of [
			["hermes-agent", "hermesagent.com/install.ps1"],
			["junie", "junie.jetbrains.com/install.ps1"],
			["openclaw", "openclaw.ai/install.ps1"],
			["openfang", "openfang.sh/install.ps1"],
			["pi", "pi.dev/install.ps1"],
		] as const) {
			const options = agentInstallOptions(slug);
			expect(options.map((option) => option.text)).toContain(
				`irm https://${address} | iex`
			);
			expect([slug, lacksWindows(options)]).toEqual([slug, false]);
		}
	});

	it("leave out unknown entries and names every object has", () => {
		for (const slug of ["claude-code", "constructor", "__proto__", ""]) {
			expect(isAgentSlug(slug)).toBe(false);
			expect(agentInstallOptions(slug)).toEqual([]);
		}
	});
});
