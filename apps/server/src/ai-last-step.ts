/**
 * The last step a tool loop may take answers in words: its tools are off.
 * Without this, a loop still looking things up when it runs out of steps
 * ends on a half sentence such as "Let me check the news." with no answer,
 * and a subagent hands that fragment back as its result.
 */
export function answerOnLastStep(maxSteps: number) {
	return ({ stepNumber }: { stepNumber: number }) =>
		stepNumber >= maxSteps - 1 ? { toolChoice: "none" as const } : {};
}
