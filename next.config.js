/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "standalone",
  // Read from disk at runtime by src/lib/ipCurrency.ts and src/lib/nameNecklaceOutlines.ts,
  // so they have to be named to end up in the standalone build.
  outputFileTracingIncludes: { "/**": ["./src/data/ip-currency.bin"], "/name-necklaces": ["./src/data/necklace-fonts/**/*"], "/orders/*": ["./src/data/necklace-fonts/**/*"], "/shops/*": ["./src/data/necklace-fonts/**/*"] },
  // Reads its own data files at start-up, which bundling breaks.
  serverExternalPackages: ["fontkit"],
  // Server Actions default to a 1MB request body limit, which a phone
  // screenshot (receipt or WhatsApp order) routinely exceeds — that was
  // crashing the AI-scan uploads with a generic server error.
  experimental: {
    // Middleware sees every request, and cuts off a body above this. Same as nginx's client_max_body_size.
    middlewareClientMaxBodySize: "20mb",
    serverActions: {
      bodySizeLimit: "16mb", // twelve photos of a piece, made smaller by the form
    },
  },
  // Saved screens of systems that have no server yet (scripts/previews). Plain pages:
  // nothing in them may run, be sent anywhere, or show up in a search engine.
  async rewrites() {
    return [{ source: "/preview/:system(gemlab-os|dineflow|slaps)", destination: "/preview/:system/index.html" }];
  },
  async headers() {
    return [
      // What cuts a stone out of its photo, 64 MB: kept for a year. A new version gets a new folder (public/cutout/1/README.md).
      { source: "/cutout/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
      {
        source: "/preview/:path*",
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Content-Security-Policy", value: "default-src 'none'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; form-action 'none'; base-uri 'none'; frame-ancestors 'none'" },
        ],
      },
    ];
  },
};

module.exports = nextConfig;
