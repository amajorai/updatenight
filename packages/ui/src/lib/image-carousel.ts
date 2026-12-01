/** The image URLs in their first order, each one only once (catalog entries sometimes list a screenshot twice). */
export function uniqueImageUrls(images: string[]): string[] {
	const seen = new Set<string>();
	const uniqueImages: string[] = [];
	for (const image of images) {
		if (seen.has(image)) {
			continue;
		}
		seen.add(image);
		uniqueImages.push(image);
	}
	return uniqueImages;
}
