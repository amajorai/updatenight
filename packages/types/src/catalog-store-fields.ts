import {
	CATALOG_STORE_LIMITS,
	type InstallFile,
	type InstallFileBundle,
} from "./catalog-store-schema.ts";
import {
	CATALOG_ENTRY_KINDS,
	type CatalogEntryKind,
	COMPONENT_DEMO_IDS,
	type ComponentDemoId,
	type ComponentPreview,
	type EntryBody,
	type PricingTier,
} from "./entry.ts";

// Field parsers and guards used by the catalog-store manifest parser in
// catalog-store.ts.

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const WINDOWS_DEVICE_NAME_PATTERN = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;
const UNSAFE_PATH_CHARACTERS = new Set([
	"<",
	">",
	":",
	'"',
	"|",
	"?",
	"*",
	"\\",
]);

export function isCatalogEntryKind(value: string): value is CatalogEntryKind {
	return CATALOG_ENTRY_KINDS.some((kind) => kind === value);
}

function isComponentDemoId(value: string): value is ComponentDemoId {
	return COMPONENT_DEMO_IDS.some((demoId) => demoId === value);
}

export function isPricingTier(value: string): value is PricingTier {
	return (
		value === "free" ||
		value === "freemium" ||
		value === "paid" ||
		value === "open-source" ||
		value === "unknown"
	);
}

function isRecord(value: unknown): value is Record<string, unknown> {
	if (typeof value !== "object" || value === null || Array.isArray(value)) {
		return false;
	}

	const prototype = Object.getPrototypeOf(value);
	return prototype === Object.prototype || prototype === null;
}

export function expectRecord(
	value: unknown,
	path: string,
	allowedKeys: readonly string[]
): Record<string, unknown> {
	if (!isRecord(value)) {
		throw new Error(`${path} must be an object`);
	}

	for (const key of Object.keys(value)) {
		if (!allowedKeys.includes(key)) {
			throw new Error(`${path}.${key} is not a supported field`);
		}
	}

	return value;
}

export function requiredString(
	record: Record<string, unknown>,
	key: string,
	path: string,
	maxBytes: number
): string {
	const value = record[key];
	if (typeof value !== "string" || value.trim().length === 0) {
		throw new Error(`${path}.${key} must be a non-empty string`);
	}
	if (new TextEncoder().encode(value).byteLength > maxBytes) {
		throw new Error(`${path}.${key} exceeds ${maxBytes} bytes`);
	}
	return value;
}

export function optionalString(
	record: Record<string, unknown>,
	key: string,
	path: string,
	maxBytes: number
): string | undefined {
	if (!(key in record)) {
		return;
	}
	return requiredString(record, key, path, maxBytes);
}

export function parseSlug(value: string, path: string): string {
	if (value.length > 160 || !SLUG_PATTERN.test(value)) {
		throw new Error(`${path} must be a lowercase URL-safe slug`);
	}
	return value;
}

export function parseHttpsUrl(value: string, path: string): string {
	let url: URL;
	try {
		url = new URL(value);
	} catch {
		throw new Error(`${path} must be a valid HTTPS URL`);
	}
	if (url.protocol !== "https:" || url.username || url.password) {
		throw new Error(`${path} must be a valid HTTPS URL`);
	}
	return value;
}

export function parseStringArray(
	value: unknown,
	path: string,
	maxItems: number,
	maxItemBytes: number
): string[] {
	if (!Array.isArray(value) || value.length > maxItems) {
		throw new Error(`${path} must be an array with at most ${maxItems} items`);
	}
	return value.map((item, index) => {
		if (
			typeof item !== "string" ||
			item.trim().length === 0 ||
			new TextEncoder().encode(item).byteLength > maxItemBytes
		) {
			throw new Error(`${path}[${index}] must be a non-empty string`);
		}
		return item;
	});
}

export function parseBody(value: unknown, path: string): EntryBody {
	const record = expectRecord(value, path, [
		"gettingStarted",
		"keyFeatures",
		"limitations",
		"overview",
		"useCases",
	]);
	return {
		gettingStarted: requiredString(record, "gettingStarted", path, 32_768),
		keyFeatures: parseStringArray(
			record.keyFeatures,
			`${path}.keyFeatures`,
			50,
			512
		),
		limitations: requiredString(record, "limitations", path, 32_768),
		overview: requiredString(record, "overview", path, 32_768),
		useCases: requiredString(record, "useCases", path, 32_768),
	};
}

/** The fill around an image preview, as on a captured live demo. */
const HEX_COLOUR_RE = /^#[0-9a-f]{6}$/i;

export function parseComponentPreview(
	value: unknown,
	path: string
): ComponentPreview {
	const record = expectRecord(value, path, [
		"background",
		"demoId",
		"type",
		"url",
	]);
	const type = requiredString(record, "type", path, 16);
	if (type === "demo") {
		const demoId = requiredString(record, "demoId", path, 32);
		if (
			!isComponentDemoId(demoId) ||
			"url" in record ||
			"background" in record
		) {
			throw new Error(`${path} has an invalid demo preview`);
		}
		return { demoId, type };
	}
	if (type === "image" || type === "video") {
		const url = parseHttpsUrl(
			requiredString(record, "url", path, 2048),
			`${path}.url`
		);
		if ("demoId" in record) {
			throw new Error(`${path} has unexpected demo metadata`);
		}
		if (!("background" in record)) {
			return { type, url };
		}
		const background = requiredString(record, "background", path, 7);
		if (type !== "image" || !HEX_COLOUR_RE.test(background)) {
			throw new Error(
				`${path}.background must be a #rrggbb colour on an image preview`
			);
		}
		return { background, type, url };
	}
	throw new Error(`${path}.type must be demo, image, or video`);
}

function isSafeInstallFilePath(value: string): boolean {
	if (
		value.length === 0 ||
		new TextEncoder().encode(value).byteLength >
			CATALOG_STORE_LIMITS.filePathBytes ||
		value.startsWith("/") ||
		hasUnsafePathCharacter(value)
	) {
		return false;
	}

	const segments = value.split("/");
	return segments.every((segment) => {
		if (
			segment.length === 0 ||
			segment === "." ||
			segment === ".." ||
			segment.trim() !== segment ||
			segment.endsWith(".") ||
			segment.toLowerCase() === ".git"
		) {
			return false;
		}

		const deviceName = segment.split(".", 1)[0] ?? "";
		return !WINDOWS_DEVICE_NAME_PATTERN.test(deviceName);
	});
}

function hasUnsafePathCharacter(value: string): boolean {
	for (const character of value) {
		const codePoint = character.codePointAt(0);
		if (
			codePoint === undefined ||
			codePoint < 0x20 ||
			codePoint === 0x7f ||
			UNSAFE_PATH_CHARACTERS.has(character)
		) {
			return true;
		}
	}
	return false;
}

export function parseInstallFiles(
	value: unknown,
	path: string
): InstallFileBundle {
	const record = expectRecord(value, path, ["files", "integrationPlan"]);
	if (
		!Array.isArray(record.files) ||
		record.files.length > CATALOG_STORE_LIMITS.fileCount
	) {
		throw new Error(
			`${path}.files must be an array with at most ${CATALOG_STORE_LIMITS.fileCount} items`
		);
	}

	let bundleBytes = 0;
	const seenPaths = new Set<string>();
	const files = record.files.map((file, index): InstallFile => {
		const filePath = `${path}.files[${index}]`;
		const fileRecord = expectRecord(file, filePath, ["content", "path"]);
		const fileName = requiredString(
			fileRecord,
			"path",
			filePath,
			CATALOG_STORE_LIMITS.filePathBytes
		);
		if (!isSafeInstallFilePath(fileName)) {
			throw new Error(`${filePath}.path must be a safe relative path`);
		}
		const duplicateKey = fileName.toLowerCase();
		if (seenPaths.has(duplicateKey)) {
			throw new Error(`${filePath}.path duplicates another file path`);
		}
		seenPaths.add(duplicateKey);

		const content = requiredString(
			fileRecord,
			"content",
			filePath,
			CATALOG_STORE_LIMITS.fileBytes
		);
		bundleBytes += new TextEncoder().encode(content).byteLength;
		if (bundleBytes > CATALOG_STORE_LIMITS.bundleBytes) {
			throw new Error(
				`${path}.files exceeds ${CATALOG_STORE_LIMITS.bundleBytes} bytes in total`
			);
		}
		return { content, path: fileName };
	});

	const integrationPlan = optionalString(
		record,
		"integrationPlan",
		path,
		CATALOG_STORE_LIMITS.integrationPlanBytes
	);
	return integrationPlan === undefined ? { files } : { files, integrationPlan };
}
