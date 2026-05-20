export interface Collection {
	_id: string;
	createdAt: Date;
	name: string;
	updatedAt: Date;
	userId: string;
}

export interface Save {
	_id: string;
	collectionIds: string[];
	createdAt: Date;
	entryId: string;
	note?: string;
	tags: string[];
	updatedAt: Date;
	userId: string;
}
