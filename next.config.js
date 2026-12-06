/** @type {import('next').NextConfig} */
module.exports = {
  reactStrictMode: false,
  outputFileTracingIncludes: {"/api/generate":["./public/bingo-icons/*.png"],"/api/card-pdf":["./public/bingo-icons/*.png"],"/api/packs/*/pdf":["./public/bingo-icons/*.png"]},
  webpack(config) {
    config.resolve.alias.canvas = false;
    return config;
  },
  async headers() {
    return [{source:"/sw.js",headers:[{key:"Cache-Control",value:"no-cache, no-store, must-revalidate"}]}];
  },
};
