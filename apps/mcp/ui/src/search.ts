import { App } from "@modelcontextprotocol/ext-apps";
import {
	parseSearchResponse,
	renderSearchResponse,
	type SearchResponse,
} from "./search-render.ts";

let currentResponse: SearchResponse | null = null;
const selectedEntryIds = new Set<string>();
const container = document.getElementById("container");

function renderCurrentResponse(): void {
	if (container && currentResponse) {
		container.innerHTML = renderSearchResponse(
			currentResponse,
			selectedEntryIds
		);
	}
}

function render(data: SearchResponse): void {
	currentResponse = data;
	selectedEntryIds.clear();
	renderCurrentResponse();
}

function renderMessage(message: string): void {
	if (!container) {
		return;
	}
	const status = document.createElement("div");
	status.className = "empty";
	status.setAttribute("role", "status");
	status.textContent = message;
	container.replaceChildren(status);
}

function getEntryUrl(item: SearchResponse["items"][number]): string {
	if (
		item.kind === "component" &&
		item.componentLibrarySlug &&
		item.componentSlug
	) {
		return `https://updatenight.com/libraries/${encodeURIComponent(item.componentLibrarySlug)}/${encodeURIComponent(item.componentSlug)}`;
	}
	if (item.kind === "component-library") {
		return `https://updatenight.com/libraries/${encodeURIComponent(item.slug)}`;
	}
	const section = item.kind === "mcp" ? "mcp" : `${item.kind}s`;
	return `https://updatenight.com/${section}/${encodeURIComponent(item.slug)}`;
}

const style = document.createElement("style");
style.textContent = `
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 16px;
    background: #0a0a0a;
    color: #fff;
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
    font-size: 14px;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
    gap: 10px;
  }
  .card {
    display: block;
    background: #111;
    border: 1px solid #1e1e1e;
    border-radius: 8px;
    padding: 14px;
    text-decoration: none;
    color: inherit;
    transition: border-color 0.15s, background 0.15s;
  }
  .card:hover {
    border-color: #333;
    background: #161616;
  }
  .selection-controls {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 14px;
  }
  .select-button, .send-selection {
    border: 1px solid #333;
    border-radius: 6px;
    background: #171717;
    color: #ddd;
    cursor: pointer;
    padding: 8px 12px;
  }
  .select-button[aria-pressed="true"], .send-selection {
    border-color: #8b5cf6;
    background: #241744;
    color: #fff;
  }
  .send-selection {
    margin-top: 10px;
  }
  .empty {
    text-align: center;
    padding: 48px 24px;
    color: #777;
    font-size: 14px;
  }
`;
document.head.appendChild(style);

if (container) {
	container.innerHTML = `<div class="empty">Waiting for search results…</div>`;
}

const app = new App({ name: "Update Night Search", version: "1.0.0" });

async function sendSelectedEntries(): Promise<void> {
	if (!currentResponse) {
		return;
	}
	const selectedEntries = currentResponse.items.filter((item) =>
		selectedEntryIds.has(item.entryId)
	);
	if (selectedEntries.length === 0) {
		return;
	}
	if (!app.getHostCapabilities()?.updateModelContext?.text) {
		renderMessage(
			"This MCP client cannot send selected items back to the assistant."
		);
		return;
	}

	const selectionText = selectedEntries
		.map(
			(item) =>
				`- ${item.name} (${item.kind}, ${item.slug}): ${item.tagline} ${getEntryUrl(item)}`
		)
		.join("\n");

	try {
		await app.updateModelContext({
			content: [
				{
					type: "text",
					text: `The user selected these Update Night entries for the current request:\n${selectionText}`,
				},
			],
		});
		renderMessage(
			`Sent ${selectedEntries.length} selected item${selectedEntries.length === 1 ? "" : "s"} to the assistant.`
		);
	} catch {
		renderMessage(
			"The selected items could not be sent. Try again in your MCP client."
		);
	}
}

container?.addEventListener("click", async (event) => {
	const target = event.target;
	if (!(target instanceof Element)) {
		return;
	}
	const button = target.closest<HTMLButtonElement>("button[data-action]");
	if (!button) {
		return;
	}

	if (button.dataset.action === "toggle-selection") {
		const entryId = button.dataset.entryId;
		const exists = currentResponse?.items.some(
			(item) => item.entryId === entryId
		);
		if (!(entryId && exists)) {
			return;
		}
		if (selectedEntryIds.has(entryId)) {
			selectedEntryIds.delete(entryId);
		} else {
			selectedEntryIds.add(entryId);
		}
		renderCurrentResponse();
		return;
	}

	if (button.dataset.action === "send-selection") {
		await sendSelectedEntries();
	}
});

app.ontoolresult = (result) => {
	const textContent = result.content?.find(
		(content): content is { type: "text"; text: string } =>
			content.type === "text"
	);
	if (!textContent?.text) {
		renderMessage("The host returned no search results. Run the search again.");
		return;
	}

	let parsed: unknown;
	try {
		parsed = JSON.parse(textContent.text);
	} catch {
		renderMessage("Search results could not be read. Run the search again.");
		return;
	}

	const response = parseSearchResponse(parsed);
	if (!response) {
		renderMessage("Search returned an invalid response. Run the search again.");
		return;
	}
	render(response);
};

app.connect().catch(() => {
	renderMessage("Could not connect the search view to your MCP client.");
});
