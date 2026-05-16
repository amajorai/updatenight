export function getDiceBearUrl(seed: string): string {
	return `https://api.dicebear.com/9.x/thumbs/svg?seed=${encodeURIComponent(seed)}`;
}
