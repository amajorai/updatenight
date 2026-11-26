import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { isAbsolute, join, relative, resolve, sep } from "node:path";

const repositoryRoot = resolve(import.meta.dir, "../../..");
const binaryPath = join(
	repositoryRoot,
	"apps",
	"cli",
	"dist",
	process.platform === "win32" ? "un.exe" : "un",
);
const temporaryRoot = resolve(tmpdir());
const installationDirectory = await mkdtemp(
	join(temporaryRoot, "updatenight-cli-install-"),
);

function assertPathInside(root: string, path: string): void {
	const child = relative(root, path);
	if (
		!child ||
		child === ".." ||
		child.startsWith(`..${sep}`) ||
		isAbsolute(child)
	) {
		throw new Error(`Refusing to access a path outside ${root}.`);
	}
}

async function runCli(
	args: string[],
	apiUrl: string,
): Promise<{ stderr: string; stdout: string }> {
	const child = Bun.spawn([binaryPath, ...args], {
		cwd: repositoryRoot,
		env: { ...process.env, UPDATENIGHT_API_URL: apiUrl },
		stderr: "pipe",
		stdout: "pipe",
	});
	const [exitCode, stdout, stderr] = await Promise.all([
		child.exited,
		new Response(child.stdout).text(),
		new Response(child.stderr).text(),
	]);
	if (exitCode !== 0) {
		throw new Error(`un ${args.join(" ")} failed: ${stderr || stdout}`);
	}
	return { stderr, stdout };
}

const server = Bun.serve({
	hostname: "127.0.0.1",
	port: 0,
	fetch(request) {
		const url = new URL(request.url);
		if (
			request.method === "GET" &&
			url.pathname === "/api/entries/component/shadcn-ui-button/files"
		) {
			return Response.json({
				files: [
					{
						path: "src/components/ui/button.tsx",
						content:
							"export function Button() { return <button>Continue</button>; }\n",
					},
				],
				integrationPlan: "Install the peer dependencies before use.",
			});
		}
		return new Response("Not found", { status: 404 });
	},
});

try {
	assertPathInside(temporaryRoot, installationDirectory);
	const apiUrl = `http://127.0.0.1:${server.port}`;
	const itemFiles = await runCli(
		["item-files", "component", "shadcn-ui-button", "--json"],
		apiUrl,
	);
	const itemBundle = JSON.parse(itemFiles.stdout) as {
		files: Array<{ path: string; content: string }>;
	};
	if (itemBundle.files[0]?.path !== "src/components/ui/button.tsx") {
		throw new Error("un item-files returned an unexpected source bundle.");
	}

	const install = await runCli(
		[
			"add",
			"component",
			"shadcn-ui-button",
			"--cwd",
			installationDirectory,
			"--json",
		],
		apiUrl,
	);
	const installResult = JSON.parse(install.stdout) as {
		files: Array<{ path: string; status: string }>;
	};
	const installedFile = join(
		installationDirectory,
		"src",
		"components",
		"ui",
		"button.tsx",
	);
	assertPathInside(installationDirectory, installedFile);
	const installedSource = await readFile(installedFile, "utf8");
	if (
		installResult.files[0]?.status !== "written" ||
		installedSource !== itemBundle.files[0]?.content
	) {
		throw new Error("un add did not write the returned source bundle.");
	}

	const validation = await runCli(
		["catalog", "validate", "--manifest", "catalog-store/manifest.json"],
		apiUrl,
	);
	if (!validation.stdout.includes("Catalog manifest is valid")) {
		throw new Error("un catalog validate did not confirm the source manifest.");
	}

	process.stdout.write(
		`PASS: compiled un inspected a bundle and installed its file under ${installationDirectory}.\n`,
	);
} finally {
	server.stop();
	assertPathInside(temporaryRoot, installationDirectory);
	await rm(installationDirectory, { force: true, recursive: true });
}
