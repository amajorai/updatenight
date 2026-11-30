/** The trimmed text of a form field, or an empty string when it is missing. */
export function formText(formData: FormData, name: string): string {
	return String(formData.get(name) ?? "").trim();
}

/** The non empty, trimmed items of a comma separated list such as tags. */
export function commaList(text: string): string[] {
	return text
		.split(",")
		.map((item) => item.trim())
		.filter(Boolean);
}
