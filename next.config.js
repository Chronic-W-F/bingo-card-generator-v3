/** @type {import('next').NextConfig} */

const withPWA = require("next-pwa")({
  dest: "public",
  register: true,
  skipWaiting: true,
  publicExcludes: ["!bingo-icons/**/*", "!banners/**/*"],
  runtimeCaching: [
    { urlPattern: ({sameOrigin,url}) => sameOrigin && url.pathname.startsWith("/api/"),handler:"NetworkOnly" },
    ...require("next-pwa/cache"),
  ],
  disable: process.env.NODE_ENV === "development",
});

const nextConfig = {
  reactStrictMode: false,

  // Required so @react-pdf/renderer works on Vercel
  webpack(config) {
    config.resolve.alias.canvas = false;
    return config;
  },
};

module.exports = withPWA(nextConfig);
