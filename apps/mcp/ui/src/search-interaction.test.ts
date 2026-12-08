import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { SITE_URL } from "./site.ts";

interface ToolResult {
	content?: Array<{ type: string; text?: string }>;
}

interface ContextUpdate {
	content: Array<{ type: "text"; text: string }>;
}

class FakeElement {
	attributes = new Map<string, string>();
	className = "";
	textContent = "";
	closestButton: FakeButton | null = null;

	closest(_selector: string): FakeButton | null {
		return this.closestButton;
	}

	setAttribute(name: string, value: string): void {
		this.attributes.set(name, value);
	}
}

class FakeButton extends FakeElement {
	dataset: { action: string; entryId?: string };

	constructor(action: string, entryId?: string) {
		super();
		this.dataset = { action, ...(entryId ? { entryId } : {}) };
		this.closestButton = this;
	}
}

class FakeContainer {
	children: FakeElement[] = [];
	private markup = "";
	private clickHandler:
		| ((event: { target: FakeElement | null }) => unknown)
		| undefined;

	get innerHTML(): string {
		return this.markup;
	}

	set innerHTML(value: string) {
		this.markup = value;
		this.children = [];
	}

	addEventListener(
		type: string,
		handler: (event: { target: FakeElement | null }) => unknown
	): void {
		if (type === "click") {
			this.clickHandler = handler;
		}
	}

	replaceChildren(...children: FakeElement[]): void {
		this.markup = "";
		this.children = children;
	}

	async clickButton(action: string, entryId?: string): Promise<void> {
		if (!this.clickHandler) {
			throw new Error("The search UI did not register a click handler.");
		}
		const button = new FakeButton(action, entryId);
		const childTarget = new FakeElement();
		childTarget.closestButton = button;
		await this.clickHandler({ target: childTarget });
	}

	get statusText(): string | undefined {
		return this.children.find((child) => child.attributes.has("role"))
			?.textContent;
	}
}

class FakeApp {
	static current: FakeApp | null = null;

	ontoolresult: ((result: ToolResult) => void) | undefined;
	capabilities: { updateModelContext?: { text?: object } } | undefined = {
		updateModelContext: { text: {} },
	};
	contextUpdates: ContextUpdate[] = [];
	updateError: Error | null = null;

	constructor(_info: unknown, _capabilities: unknown) {
		FakeApp.current = this;
	}

	getHostCapabilities(): typeof this.capabilities {
		return this.capabilities;
	}

	updateModelContext(params: ContextUpdate): Promise<{ _meta?: object }> {
		this.contextUpdates.push(params);
		if (this.updateError) {
			return Promise.reject(this.updateError);
		}
		return Promise.resolve({});
	}

	connect(): Promise<void> {
		return Promise.resolve();
	}
}

const container = new FakeContainer();
const originalDocument = Object.getOwnPropertyDescriptor(
	globalThis,
	"document"
);
const originalElement = Object.getOwnPropertyDescriptor(globalThis, "Element");

Object.defineProperty(globalThis, "Element", {
	configurable: true,
	value: FakeElement,
});
Object.defineProperty(globalThis, "document", {
	configurable: true,
	value: {
		createElement: () => new FakeElement(),
		head: { appendChild: (_element: FakeElement) => undefined },
		getElementById: (id: string) => (id === "container" ? container : null),
	},
});

mock.module("@modelcontextprotocol/ext-apps", () => ({ App: FakeApp }));
await import("./search.ts");

afterAll(() => {
	if (originalDocument) {
		Object.defineProperty(globalThis, "document", originalDocument);
	} else {
		Reflect.deleteProperty(globalThis, "document");
	}
	if (originalElement) {
		Object.defineProperty(globalThis, "Element", originalElement);
	} else {
		Reflect.deleteProperty(globalThis, "Element");
	}
});

beforeEach(() => {
	container.innerHTML = "";
	currentApp().contextUpdates = [];
	currentApp().capabilities = { updateModelContext: { text: {} } };
	currentApp().updateError = null;
});

const entries = [
	{
		entryId: "agent-search",
		kind: "tool",
		name: "Agent Search",
		pricing: "free",
		score: 0.9,
		slug: "agent-search",
		tagline: "Search agents",
	},
	{
		componentLibrarySlug: "shadcn-ui",
		componentSlug: "button",
		entryId: "shadcn-button",
		kind: "component",
		name: "Button",
		pricing: "open-source",
		score: 0.8,
		slug: "shadcn-button",
		tagline: "A component button",
	},
];

function currentApp(): FakeApp {
	if (!FakeApp.current) {
		throw new Error("The MCP app was not created.");
	}
	return FakeApp.current;
}

function deliverSearchResults(): void {
	const handler = currentApp().ontoolresult;
	if (!handler) {
		throw new Error("The search UI did not register its tool-result handler.");
	}
	handler({
		content: [
			{
				type: "text",
				text: JSON.stringify({
					blurred: false,
					items: entries,
					query: "buttons and agents",
					total: entries.length,
				}),
			},
		],
	});
}

describe("MCP search result interactions", () => {
	test("selects, deselects, and sends the selected results as model context", async () => {
		deliverSearchResults();
		expect(container.innerHTML).toContain(
			'data-entry-id="agent-search" aria-pressed="false"'
		);
		expect(container.innerHTML).toContain(
			'data-entry-id="shadcn-button" aria-pressed="false"'
		);
		expect(container.innerHTML).not.toContain('data-action="send-selection"');

		await container.clickButton("toggle-selection", "shadcn-button");
		await container.clickButton("toggle-selection", "agent-search");
		expect(container.innerHTML).toContain(
			'data-entry-id="agent-search" aria-pressed="true"'
		);
		expect(container.innerHTML).toContain(
			'data-entry-id="shadcn-button" aria-pressed="true"'
		);
		expect(container.innerHTML).toContain("Use 2 selected");

		await container.clickButton("toggle-selection", "agent-search");
		expect(container.innerHTML).toContain(
			'data-entry-id="agent-search" aria-pressed="false"'
		);
		expect(container.innerHTML).toContain(
			'data-entry-id="shadcn-button" aria-pressed="true"'
		);
		expect(container.innerHTML).toContain("Use 1 selected");

		await container.clickButton("toggle-selection", "shadcn-button");
		expect(container.innerHTML).not.toContain('data-action="send-selection"');
		await container.clickButton("send-selection");
		expect(currentApp().contextUpdates).toEqual([]);

		await container.clickButton("toggle-selection", "agent-search");
		await container.clickButton("toggle-selection", "shadcn-button");
		await container.clickButton("send-selection");

		expect(currentApp().contextUpdates).toEqual([
			{
				content: [
					{
						type: "text",
						text: [
							"The user selected these Update Night entries for the current request:",
							`- Agent Search (tool, agent-search): Search agents ${SITE_URL}/tools/agent-search`,
							`- Button (component, shadcn-button): A component button ${SITE_URL}/libraries/shadcn-ui/button`,
						].join("\n"),
					},
				],
			},
		]);
		expect(container.statusText).toBe(
			"Sent 2 selected items to the assistant."
		);
	});

	test("does not send when the host lacks text context support", async () => {
		deliverSearchResults();
		currentApp().capabilities = {};
		await container.clickButton("toggle-selection", "agent-search");
		await container.clickButton("send-selection");

		expect(currentApp().contextUpdates).toEqual([]);
		expect(container.statusText).toBe(
			"This MCP client cannot send selected items back to the assistant."
		);

		deliverSearchResults();
		currentApp().capabilities = { updateModelContext: {} };
		await container.clickButton("toggle-selection", "agent-search");
		await container.clickButton("send-selection");

		expect(currentApp().contextUpdates).toEqual([]);
		expect(container.statusText).toBe(
			"This MCP client cannot send selected items back to the assistant."
		);
	});

	test("shows an error when the host rejects or cannot parse a context update", async () => {
		deliverSearchResults();
		currentApp().updateError = new Error("Malformed host response");
		await container.clickButton("toggle-selection", "agent-search");
		await container.clickButton("send-selection");

		expect(currentApp().contextUpdates).toHaveLength(1);
		expect(container.statusText).toBe(
			"The selected items could not be sent. Try again in your MCP client."
		);
		expect(container.statusText).not.toContain("Malformed host response");
	});

	test("reports missing, malformed JSON, and invalid tool results", () => {
		const onToolResult = currentApp().ontoolresult;
		if (!onToolResult) {
			throw new Error(
				"The search UI did not register its tool-result handler."
			);
		}

		onToolResult({ content: [] });
		expect(container.statusText).toBe(
			"The host returned no search results. Run the search again."
		);

		onToolResult({ content: [{ type: "text", text: "not JSON" }] });
		expect(container.statusText).toBe(
			"Search results could not be read. Run the search again."
		);

		onToolResult({
			content: [
				{ type: "text", text: JSON.stringify({ items: [], query: 17 }) },
			],
		});
		expect(container.statusText).toBe(
			"Search returned an invalid response. Run the search again."
		);
	});
});
