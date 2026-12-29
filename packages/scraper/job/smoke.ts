/**
 * Runs while the image is built: every module of the job loads and the cover
 * browser starts. Needs no settings, network or database.
 */
import { launchCoverBrowser } from "../src/bulk/cover-browser.ts";
import { loadPipelineDeps } from "../src/bulk/deps.ts";

await import("../src/bulk/cli.ts");
await import("../src/job/embed.ts");
await import("../src/job/scrape-window.ts");
await import("@updatenight/db");
await loadPipelineDeps();
const browser = await launchCoverBrowser();
await browser.close();
console.log("The job's modules load and its browser starts.");
process.exit(0);
