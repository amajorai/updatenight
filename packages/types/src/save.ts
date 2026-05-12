export interface Save {
	_id: string;
	createdAt: Date;
	entryId: string;
	note?: string;
	tags: string[];
	updatedAt: Date;
	userId: string;
}
