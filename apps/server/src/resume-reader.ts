/**
 * The process that reads the text of one PDF resume, built as its own entry
 * of the server bundle (tsdown.config.ts). The server starts it for each file
 * with no environment, and ends it when it takes too long or too much memory
 * (packages/api/src/lib/profile-import/resume-file.ts). Not for use by hand.
 */
import { runResumeReader } from "@updatenight/api/resume-reader";

process.exit(await runResumeReader());
