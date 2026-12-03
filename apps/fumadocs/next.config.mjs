import { createMDX } from "fumadocs-mdx/next";

const withMDX = createMDX();

/** @type {import('next').NextConfig} */
const config = {
  // Native image renderers. fumadocs-ui/og/takumi imports takumi-js, so it
  // must stay external like @takumi-rs/image-response.
  serverExternalPackages: ["@takumi-rs/image-response", "takumi-js"],
  reactStrictMode: true,
};

export default withMDX(config);
