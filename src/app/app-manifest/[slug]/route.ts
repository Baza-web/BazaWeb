import { NextResponse } from "next/server";
import { db } from "@/lib/db";

/**
 * What a phone reads when a business's staff put the app on their home screen:
 * their own business's name and logo. Public like the sign-in page of a shop's
 * own address, and holds nothing more than that page shows.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const business = await db.business.findUnique({ where: { slug }, select: { name: true, logoUrl: true } });
  if (!business) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(
    {
      name: business.name,
      short_name: business.name,
      start_url: "/dashboard",
      display: "standalone",
      background_color: "#f7f7f8",
      theme_color: "#080b11",
      icons: [
        ...(business.logoUrl ? [{ src: business.logoUrl, sizes: "any" }] : []),
        { src: "/icons/gemlog-192.png", sizes: "192x192", type: "image/png" },
        { src: "/icons/gemlog-512.png", sizes: "512x512", type: "image/png" },
      ],
    },
    { headers: { "Content-Type": "application/manifest+json" } },
  );
}
