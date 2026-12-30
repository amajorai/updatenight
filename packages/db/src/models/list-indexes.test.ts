import { describe, expect, it } from "bun:test";
import { Brand } from "./brand.model";
import { CommunityPost } from "./community-post.model";
import { Entry } from "./entry.model";
import { News } from "./news.model";
import { SharedStack } from "./shared-stack.model";
import { TodoGithub } from "./todo-github.model";
import { TodoItem } from "./todo-item.model";
import { View } from "./view.model";

const keysOf = (model: typeof Entry) =>
	model.schema.indexes().map(([keys]) => JSON.stringify(keys));

describe("indexes behind the public list queries", () => {
	it("covers published entry lists, category lists and brand lists", () => {
		const keys = keysOf(Entry);

		expect(keys).toContain(JSON.stringify({ status: 1, publishedAt: -1 }));
		expect(keys).toContain(
			JSON.stringify({ status: 1, kind: 1, categories: 1, publishedAt: -1 })
		);
		expect(keys).toContain(
			JSON.stringify({ brandId: 1, status: 1, publishedAt: -1 })
		);
	});

	it("covers the published news timeline", () => {
		expect(keysOf(News)).toContain(JSON.stringify({ status: 1, postedAt: -1 }));
	});

	it("covers the stories of one outlet, newest first", () => {
		expect(keysOf(News)).toContain(
			JSON.stringify({ brandId: 1, status: 1, postedAt: -1 })
		);
	});

	it("covers one person's posts, newest first", () => {
		expect(keysOf(CommunityPost)).toContain(
			JSON.stringify({ authorId: 1, createdAt: -1 })
		);
	});

	it("covers what one person viewed and liked, for the For You feed", () => {
		expect(keysOf(View)).toContain(
			JSON.stringify({ userId: 1, createdAt: -1 })
		);
		expect(keysOf(CommunityPost)).toContain(
			JSON.stringify({ likedBy: 1, updatedAt: -1 })
		);
	});

	it("keeps one publisher per outlet address and lets brands without one be", () => {
		const outletIndex = Brand.schema
			.indexes()
			.find(
				([keys]) => JSON.stringify(keys) === JSON.stringify({ outletKey: 1 })
			);

		expect(outletIndex?.[1]).toMatchObject({
			unique: true,
			partialFilterExpression: { outletKey: { $type: "string" } },
		});
	});

	it("finds a shared stack by the id in its link, and an owner's stacks last changed first", () => {
		const indexes = SharedStack.schema.indexes();
		const publicId = indexes.find(
			([keys]) => JSON.stringify(keys) === JSON.stringify({ publicId: 1 })
		);

		expect(publicId?.[1]).toMatchObject({ unique: true });
		expect(indexes.map(([keys]) => JSON.stringify(keys))).toContain(
			JSON.stringify({ ownerId: 1, updatedAt: -1 })
		);
	});

	it("lists a member's todos, and imports an issue once per member", () => {
		const indexes = TodoItem.schema.indexes();
		const source = indexes.find(
			([keys]) =>
				JSON.stringify(keys) === JSON.stringify({ userId: 1, sourceKey: 1 })
		);

		expect(indexes.map(([keys]) => JSON.stringify(keys))).toContain(
			JSON.stringify({ userId: 1, doneAt: -1, _id: -1 })
		);
		expect(source?.[1]).toMatchObject({
			unique: true,
			partialFilterExpression: { sourceKey: { $type: "string" } },
		});
		expect(keysOf(TodoGithub)).toContain(JSON.stringify({ nextRunAt: 1 }));
	});
});
