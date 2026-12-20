import type { ModelMessage } from "ai";

/**
 * Said to the model on the last step a tool loop may take. Turning the tools
 * off alone is not enough: some models then write their tool call out as
 * text, and a subagent hands that markup back as its result.
 */
export const LAST_STEP_NOTE =
	"You have no lookups left. Do not call any tool. Write your answer now in plain words, from what you already found. If something is still unknown, say so.";

/**
 * The last step a tool loop may take answers in words: its tools are off and
 * the model is told to answer. Without this, a loop still looking things up
 * when it runs out of steps ends on a half sentence such as "Let me check
 * the news." with no answer.
 */
export function answerOnLastStep(maxSteps: number) {
	return ({
		messages,
		stepNumber,
	}: {
		messages: ModelMessage[];
		stepNumber: number;
	}) =>
		stepNumber >= maxSteps - 1
			? {
					messages: [
						...messages,
						{ content: LAST_STEP_NOTE, role: "user" as const },
					],
					toolChoice: "none" as const,
				}
			: {};
}

/** Tool-call markup some models write as text (DeepSeek's DSML tags). */
const TOOL_MARKUP = /<[|｜][^>]*?(?:DSML|tool[▁_ ]?call)[\s\S]*$/iu;

/** A result with any tool call written out as text cut off. */
export function withoutToolMarkup(text: string): string {
	return text.replace(TOOL_MARKUP, "").trim();
}
