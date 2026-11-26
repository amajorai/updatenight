import { expect, mock, test } from "bun:test";

type Input = {
  data: { entryId: string };
  context: { session: { user: { role: string } } | null };
};
let gated = false;
mock.module("@tanstack/react-start", () => ({
  createServerFn: () => ({
    middleware(value: unknown[]) {
      gated = value.length === 1;
      return this;
    },
    inputValidator() {
      return this;
    },
    handler(callback: (input: Input) => Promise<unknown>) {
      return callback;
    },
  }),
}));
mock.module("@/middleware/auth", () => ({ authMiddleware: {} }));
const id = "012345678901234567890123";
let query: Record<string, unknown> = {};
let published = false;
mock.module("@updatenight/db", () => ({
  connectMongo: async () => undefined,
  Entry: {
    findOne(filter: Record<string, unknown>) {
      query = filter;
      return {
        lean: async () =>
          filter.status
            ? published
              ? { _id: id, name: "public", status: "published" }
              : null
            : { _id: id, name: "draft", status: "draft" },
      };
    },
  },
}));
const { fetchEntryPreview } = await import("./fetch-entry-preview");
test("public and ordinary users cannot retrieve drafts while admins retain preview access", async () => {
  expect(gated).toBe(true);
  for (const session of [
    null,
    { user: { role: "user" } },
    { user: { role: "editor" } },
  ]) {
    expect(
      await fetchEntryPreview({
        data: { entryId: id },
        context: { session },
      } as never),
    ).toBeNull();
    expect(query).toEqual({ _id: id, status: "published" });
  }
  expect(
    await fetchEntryPreview({
      data: { entryId: id },
      context: { session: { user: { role: "admin" } } },
    } as never),
  ).toHaveProperty("name", "draft");
  expect(query).toEqual({ _id: id });
});

test("ordinary users retain published entry access", async () => {
  published = true;
  expect(
    await fetchEntryPreview({
      data: { entryId: id },
      context: { session: { user: { role: "user" } } },
    } as never),
  ).toHaveProperty("name", "public");
  expect(query).toEqual({ _id: id, status: "published" });
});
