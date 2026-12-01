// A stand-in for the R2 bucket that the upload route tests share: fake S3
// commands and client for mock.module("@aws-sdk/client-s3"), the R2
// settings for mock.module("@updatenight/env/server"), and a log of every
// command the routes send.

export const FAKE_R2_PUBLIC_URL = "https://cdn.example.test";

export interface FakeR2Call {
	command: "delete" | "put";
	input: Record<string, unknown>;
}

export function createFakeR2() {
	const calls: FakeR2Call[] = [];
	const failures: { delete: Error | null; put: Error | null } = {
		delete: null,
		put: null,
	};
	const env: Record<string, string | undefined> = {};

	class PutObjectCommand {
		readonly input: Record<string, unknown>;
		constructor(input: Record<string, unknown>) {
			this.input = input;
		}
	}
	class DeleteObjectCommand {
		readonly input: Record<string, unknown>;
		constructor(input: Record<string, unknown>) {
			this.input = input;
		}
	}
	class S3Client {
		send(command: PutObjectCommand | DeleteObjectCommand) {
			const name = command instanceof PutObjectCommand ? "put" : "delete";
			calls.push({ command: name, input: command.input });
			const failure = failures[name];
			return failure ? Promise.reject(failure) : Promise.resolve({});
		}
	}

	/** Every setting present, no calls logged and no failures armed. */
	function reset(bucket = "bucket") {
		for (const key of Object.keys(env)) {
			delete env[key];
		}
		Object.assign(env, {
			R2_ACCOUNT_ID: "account",
			R2_ACCESS_KEY_ID: "access-key",
			R2_SECRET_ACCESS_KEY: "secret-key",
			R2_BUCKET: bucket,
			R2_PUBLIC_URL: FAKE_R2_PUBLIC_URL,
		});
		calls.length = 0;
		failures.delete = null;
		failures.put = null;
	}

	return {
		calls,
		env,
		failures,
		reset,
		s3Module: { DeleteObjectCommand, PutObjectCommand, S3Client },
	};
}
