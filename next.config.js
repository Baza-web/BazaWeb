/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "standalone",
  // Read from disk at runtime by src/lib/ipCurrency.ts and src/lib/nameNecklaceOutlines.ts,
  // so they have to be named to end up in the standalone build.
  outputFileTracingIncludes: { "/**": ["./src/data/ip-currency.bin"], "/name-necklaces": ["./src/data/necklace-fonts/**/*"] },
  // Reads its own data files at start-up, which bundling breaks.
  serverExternalPackages: ["fontkit"],
  // Server Actions default to a 1MB request body limit, which a phone
  // screenshot (receipt or WhatsApp order) routinely exceeds — that was
  // crashing the AI-scan uploads with a generic server error.
  experimental: {
    serverActions: {
      bodySizeLimit: "10mb",
    },
  },
};

module.exports = nextConfig;
