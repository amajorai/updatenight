// The model behind the AI tab of the composer (#253), made up. Beside the
// scenes of the AI chat, which bring a model of their own, that one answers;
// it gives the same words.

export const ANSWER = "Yes, that works.";

const line = (value) => `data: ${JSON.stringify(value)}\n\n`;

function model(request) {
	if (!request.url.endsWith("/chat/completions")) {
		return new Response("{}", { status: 400 });
	}
	return new Response(
		[
			line({ choices: [{ delta: { content: ANSWER } }] }),
			line({ choices: [{ delta: {}, finish_reason: "stop" }] }),
			"data: [DONE]\n\n",
		].join(""),
		{ headers: { "content-type": "text/event-stream" } }
	);
}

export const answers = { "opencode.ai": model };
