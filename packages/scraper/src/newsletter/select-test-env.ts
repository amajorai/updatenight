/**
 * Imported first by the newsletter tests that load the AI or database
 * packages: those read the server settings when they load, and a test has
 * none. Nothing in these tests connects anywhere. Tests only.
 */
process.env.SKIP_ENV_VALIDATION = "1";
