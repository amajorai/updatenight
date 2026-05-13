import { getNodeAutoInstrumentations } from "@opentelemetry/auto-instrumentations-node";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { NodeSDK } from "@opentelemetry/sdk-node";

const AXIOM_TRACES_ENDPOINT = "https://api.axiom.co/v1/traces";

let sdk: NodeSDK | null = null;

export function initOtel(options?: {
	serviceName?: string;
	token?: string;
	dataset?: string;
}): void {
	const token = options?.token ?? process.env.AXIOM_API_KEY;
	const dataset = options?.dataset ?? process.env.AXIOM_DATASET;

	if (!(token && dataset)) {
		return;
	}

	const exporter = new OTLPTraceExporter({
		url: AXIOM_TRACES_ENDPOINT,
		headers: {
			Authorization: `Bearer ${token}`,
			"X-Axiom-Dataset": dataset,
		},
	});

	sdk = new NodeSDK({
		serviceName: options?.serviceName ?? "updatenight-server",
		traceExporter: exporter,
		instrumentations: [
			getNodeAutoInstrumentations({
				"@opentelemetry/instrumentation-fs": { enabled: false },
			}),
		],
	});

	sdk.start();
}

export async function shutdownOtel(): Promise<void> {
	await sdk?.shutdown();
}
