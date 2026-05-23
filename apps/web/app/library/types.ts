export interface SavedEntry {
	_id: string;
	collectionIds: string[];
	createdAt: string;
	entry: {
		_id: string;
		kind: string;
		slug: string;
		name: string;
		tagline: string;
		ogImage?: string;
		pricing: string;
		categories: string[];
		sponsored: boolean;
		featured: boolean;
	};
	note?: string;
	tags: string[];
}

export interface CollectionItem {
	_id: string;
	name: string;
}
