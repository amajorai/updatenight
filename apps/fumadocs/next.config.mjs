import { createMDX } from "fumadocs-mdx/next";

const withMDX = createMDX();

/** @type {import('next').NextConfig} */
const config = {
  // apps/fumadocs/Dockerfile ships the self-contained server in .next/standalone.
  output: "standalone",
  // Native image renderers. fumadocs-ui/og/takumi imports takumi-js, so it
  // must stay external like @takumi-rs/image-response.
  serverExternalPackages: ["@takumi-rs/image-response", "takumi-js"],
  reactStrictMode: true,
  experimental: {
    // Build workers for page generation. Next defaults to one per CPU core less
    // one, and each worker loads the whole app: the deploy host ran out of
    // memory on 3 Dec. Two keep the Docker build small.
    cpus: 2,
    // The Docker build stage is thrown away, so Turbopack's persistent build
    // cache only adds disk writes and memory there (apps/fumadocs/Dockerfile
    // sets DOCS_DISABLE_BUILD_CACHE=1). Local builds keep it.
    turbopackFileSystemCacheForBuild:
      process.env.DOCS_DISABLE_BUILD_CACHE !== "1",
  },
};

export default withMDX(config);
