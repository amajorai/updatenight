import { beforeEach, describe, expect, it, mock } from "bun:test";

const envState = {
	ANTHROPIC_API_KEY: undefined as string | undefined,
	GOOGLE_GENERATIVE_AI_API_KEY: "test-google-key",
};

let credentialsContent: string | null = null;

const mockAnthropicProvider = mock((_modelId: string) => ({
	id: "mock-anthropic-model",
}));
const mockCreateAnthropic = mock(
	(..._args: unknown[]) => mockAnthropicProvider
);

const mockGoogleProvider = mock((_modelId: string) => ({
	id: "mock-google-model",
}));
const mockCreateGoogleGenerativeAI = mock(
	(..._args: unknown[]) => mockGoogleProvider
);

mock.module("node:fs", () => ({
	readFileSync: (_path: string, _encoding?: string) => {
		if (credentialsContent === null) {
			throw new Error("ENOENT: no such file");
		}
		return credentialsContent;
	},
}));

mock.module("@ai-sdk/anthropic", () => ({
	createAnthropic: mockCreateAnthropic,
}));

mock.module("@ai-sdk/google", () => ({
	createGoogleGenerativeAI: mockCreateGoogleGenerativeAI,
}));

mock.module("@updatenight/env/server", () => ({
	env: envState,
}));

const { getLanguageModel } = await import("./model.ts");

describe("getLanguageModel", () => {
	beforeEach(() => {
		envState.ANTHROPIC_API_KEY = undefined;
		credentialsContent = null;
		mockCreateAnthropic.mockClear();
		mockCreateGoogleGenerativeAI.mockClear();
	});

	it("uses ANTHROPIC_API_KEY as apiKey when set", () => {
		envState.ANTHROPIC_API_KEY = "sk-ant-test123";
		const { modelId } = getLanguageModel();
		expect(mockCreateAnthropic).toHaveBeenCalledTimes(1);
		expect(mockCreateAnthropic).toHaveBeenCalledWith({
			apiKey: "sk-ant-test123",
		});
		expect(mockCreateGoogleGenerativeAI).not.toHaveBeenCalled();
		expect(modelId).toBe("claude-sonnet-4-6");
	});

	it("uses OAuth token as authToken (Bearer) when ANTHROPIC_API_KEY is not set", () => {
		credentialsContent = JSON.stringify({
			claudeAiOauth: {
				accessToken: "oauth-token-123",
				expiresAt: Date.now() + 60 * 60 * 1000,
			},
		});
		const { modelId } = getLanguageModel();
		expect(mockCreateAnthropic).toHaveBeenCalledTimes(1);
		expect(mockCreateAnthropic).toHaveBeenCalledWith({
			authToken: "oauth-token-123",
		});
		expect(mockCreateGoogleGenerativeAI).not.toHaveBeenCalled();
		expect(modelId).toBe("claude-sonnet-4-6");
	});

	it("does NOT use apiKey for OAuth token (regression: the original bug)", () => {
		credentialsContent = JSON.stringify({
			claudeAiOauth: {
				accessToken: "oauth-token-123",
				expiresAt: Date.now() + 60 * 60 * 1000,
			},
		});
		getLanguageModel();
		const callArgs = mockCreateAnthropic.mock.calls[0]?.[0] as
			| Record<string, unknown>
			| undefined;
		expect(callArgs).toBeDefined();
		expect(callArgs).not.toHaveProperty("apiKey");
		expect(callArgs).toHaveProperty("authToken");
	});

	it("falls back to Gemini when OAuth token is expired", () => {
		credentialsContent = JSON.stringify({
			claudeAiOauth: {
				accessToken: "expired-token",
				expiresAt: Date.now() - 1000,
			},
		});
		const { modelId } = getLanguageModel();
		expect(mockCreateAnthropic).not.toHaveBeenCalled();
		expect(mockCreateGoogleGenerativeAI).toHaveBeenCalledTimes(1);
		expect(modelId).toBe("gemini-3.1-flash-lite");
	});

	it("falls back to Gemini when OAuth token expires within the 5-minute buffer", () => {
		credentialsContent = JSON.stringify({
			claudeAiOauth: {
				accessToken: "near-expiry-token",
				expiresAt: Date.now() + 4 * 60 * 1000,
			},
		});
		const { modelId } = getLanguageModel();
		expect(mockCreateAnthropic).not.toHaveBeenCalled();
		expect(mockCreateGoogleGenerativeAI).toHaveBeenCalledTimes(1);
		expect(modelId).toBe("gemini-3.1-flash-lite");
	});

	it("uses OAuth token when it expires outside the 5-minute buffer", () => {
		credentialsContent = JSON.stringify({
			claudeAiOauth: {
				accessToken: "valid-token",
				expiresAt: Date.now() + 6 * 60 * 1000,
			},
		});
		const { modelId } = getLanguageModel();
		expect(mockCreateAnthropic).toHaveBeenCalledWith({
			authToken: "valid-token",
		});
		expect(modelId).toBe("claude-sonnet-4-6");
	});

	it("falls back to Gemini when credentials file does not exist", () => {
		credentialsContent = null;
		const { modelId } = getLanguageModel();
		expect(mockCreateAnthropic).not.toHaveBeenCalled();
		expect(mockCreateGoogleGenerativeAI).toHaveBeenCalledTimes(1);
		expect(modelId).toBe("gemini-3.1-flash-lite");
	});

	it("falls back to Gemini when credentials have no accessToken", () => {
		credentialsContent = JSON.stringify({ claudeAiOauth: {} });
		const { modelId } = getLanguageModel();
		expect(mockCreateAnthropic).not.toHaveBeenCalled();
		expect(mockCreateGoogleGenerativeAI).toHaveBeenCalledTimes(1);
		expect(modelId).toBe("gemini-3.1-flash-lite");
	});

	it("falls back to Gemini when credentials file contains invalid JSON", () => {
		credentialsContent = "not-valid-json{{{";
		const { modelId } = getLanguageModel();
		expect(mockCreateAnthropic).not.toHaveBeenCalled();
		expect(mockCreateGoogleGenerativeAI).toHaveBeenCalledTimes(1);
		expect(modelId).toBe("gemini-3.1-flash-lite");
	});

	it("uses OAuth token with no expiresAt field (no-expiry token)", () => {
		credentialsContent = JSON.stringify({
			claudeAiOauth: { accessToken: "no-expiry-token" },
		});
		const { modelId } = getLanguageModel();
		expect(mockCreateAnthropic).toHaveBeenCalledWith({
			authToken: "no-expiry-token",
		});
		expect(modelId).toBe("claude-sonnet-4-6");
	});

	it("prefers ANTHROPIC_API_KEY over OAuth token when both are available", () => {
		envState.ANTHROPIC_API_KEY = "sk-ant-preferred";
		credentialsContent = JSON.stringify({
			claudeAiOauth: {
				accessToken: "oauth-token-123",
				expiresAt: Date.now() + 60 * 60 * 1000,
			},
		});
		getLanguageModel();
		expect(mockCreateAnthropic).toHaveBeenCalledWith({
			apiKey: "sk-ant-preferred",
		});
		expect(mockCreateAnthropic).not.toHaveBeenCalledWith(
			expect.objectContaining({ authToken: expect.anything() })
		);
	});

	it("passes Google API key to Gemini fallback", () => {
		const { modelId } = getLanguageModel();
		expect(mockCreateGoogleGenerativeAI).toHaveBeenCalledWith({
			apiKey: "test-google-key",
		});
		expect(modelId).toBe("gemini-3.1-flash-lite");
	});
});
