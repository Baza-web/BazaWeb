import "server-only";
import { askingPrice, asCurrency, type Price } from "./currency";
import crypto from "crypto";
import { headers } from "next/headers";
import QRCodeLib from "qrcode";
import { db, unscopedDb } from "./db";
import type { QRTargetType } from "@prisma/client";
import type { GemDetails } from "@/lib/gemDetails";

/** Short, URL-safe, unambiguous (no 0/O/1/I/l) — printed on a physical label, so it must be easy to read back if ever typed by hand. */
const ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

export function generateQRCodeSlug(): string {
  const bytes = crypto.randomBytes(8);
  let code = "";
  for (const b of bytes) code += ALPHABET[b % ALPHABET.length];
  return code;
}

/**
 * The origin baked into every printed QR. A sticker is permanent, so this
 * must never change once labels are in circulation:
 *
 *  1. QR_PUBLIC_BASE_URL — the dedicated public "verify" host (production:
 *     https://verify.baza-boutique.com). Short on purpose: fewer characters
 *     means a smaller QR grid, which is what makes a ~10 mm sticker scannable.
 *     nginx serves only /q/… on that host (see nginx/verify.ssl.conf), so the
 *     staff login is never reachable from a customer's scan.
 *  2. NEXT_PUBLIC_APP_URL — what QR codes used before the verify host existed.
 *     Codes printed with it keep working: /q/<code> is the same route on
 *     both hosts.
 *  3. The real host nginx forwarded for this request (same source
 *     requestOrigin.ts trusts) rather than throwing — a missing env var
 *     shouldn't take down the whole QR Management page.
 */
async function qrPublicBaseUrl() {
  const base = process.env.QR_PUBLIC_BASE_URL || process.env.NEXT_PUBLIC_APP_URL;
  if (base) return base.replace(/\/+$/, "");

  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  if (!host) throw new Error("Couldn't determine this site's public URL — set QR_PUBLIC_BASE_URL (or NEXT_PUBLIC_APP_URL) and redeploy.");
  const proto = h.get("x-forwarded-proto") ?? "https";
  return `${proto}://${host}`;
}

export async function qrScanUrl(code: string) {
  return `${await qrPublicBaseUrl()}/q/${code}`;
}

/** PNG data URL — embedded directly in the admin page and the printable label, no file storage needed since it's cheap to regenerate from the code string. */
export async function generateQRImageDataUrl(code: string): Promise<string> {
  return QRCodeLib.toDataURL(await qrScanUrl(code), { width: 480, margin: 2 });
}

export type QRSymbol = {
  /** Squares per side (21 for the smallest QR, +4 per "version"). */
  modules: number;
  /** One SVG path, in module units, covering every dark square — drawn in a `0 0 modules modules` viewBox. */
  path: string;
};

const EC_LEVELS = ["H", "Q", "M", "L"] as const;

/**
 * The QR for `text` as vector data, for labels. Picks the SMALLEST grid that
 * can hold the text (physical size per square is what decides whether a tiny
 * sticker scans), then the strongest error correction that still fits that
 * same grid — so robustness is never bought with smaller squares. No quiet
 * zone is included: the label layout keeps clear white space around it.
 */
export function buildQRSymbol(text: string): QRSymbol {
  let best: ReturnType<typeof QRCodeLib.create> | null = null;
  for (const errorCorrectionLevel of EC_LEVELS) {
    let candidate: ReturnType<typeof QRCodeLib.create>;
    try {
      candidate = QRCodeLib.create(text, { errorCorrectionLevel });
    } catch {
      continue; // too long for this level at any size
    }
    // Strictly-smaller only: levels are tried strongest first, so a tie keeps the stronger one.
    if (!best || candidate.modules.size < best.modules.size) best = candidate;
  }
  if (!best) throw new Error("That link is too long to fit in a QR code.");

  const { size, data } = best.modules;
  let path = "";
  for (let y = 0; y < size; y++) {
    let x = 0;
    while (x < size) {
      if (!data[y * size + x]) {
        x++;
        continue;
      }
      let run = 1;
      while (x + run < size && data[y * size + x + run]) run++;
      path += `M${x} ${y}h${run}v1h-${run}z`;
      x += run;
    }
  }
  return { modules: size, path };
}

export type PublicTarget =
  | { kind: "redirect"; url: string }
  | { kind: "product"; name: string; sku: string; category: string; metalType: string | null; metalPurity: string | null; gemstoneType: string | null; caratWeight: number | null; clarity: string | null; cut: string | null; details: GemDetails; certification: string | null; images: string[]; price: Price | null }
  | { kind: "gemstone"; gemstoneType: string; caratWeight: number | null; cut: string | null; color: string | null; clarity: string | null; origin: string | null; treatment: string | null; certificateNumber: string | null; verified: boolean; photos: string[] }
  | { kind: "certificate"; certificateNumber: string; issuingAuthority: string | null; goldSpecification: string | null; verificationStatus: string }
  | { kind: "boutique"; name: string; address: string | null; phone: string | null; latitude: number | null; longitude: number | null }
  | { kind: "tour"; title: string; description: string | null; destination: string | null; durationMinutes: number | null; priceAdult: number | null; currency: string; images: string[] }
  | { kind: "not_found" };

/**
 * Resolves a QR code's scan-time destination to ONLY public-safe fields —
 * never cost price, never a customer's name, never an order's value. A
 * target that's been deleted since the QR was printed (or deactivated)
 * resolves to not_found rather than throwing, since a stale physical
 * label is an ordinary, expected occurrence, not an error.
 *
 * `businessId` is the QR row's own business. Every lookup goes through the
 * unscoped client with that id as an explicit filter (see unscopedDb in
 * ./db for why): the result is the same for an anonymous customer and for a
 * staff member of any business, and a code can never resolve to another
 * business's record even if its targetId were somehow wrong.
 *
 * A product's selling price is public-safe only when that business has
 * switched on "Show price on QR page" (Business.qrShowPrice, default off);
 * the decision is made here, not in the page, so the page cannot show a
 * price it was never given.
 */
export async function resolveQRTarget(targetType: QRTargetType, targetId: string | null, externalUrl: string | null, businessId: string): Promise<PublicTarget> {
  if (targetType === "CAMPAIGN") {
    return externalUrl ? { kind: "redirect", url: externalUrl } : { kind: "not_found" };
  }
  if (!targetId) return { kind: "not_found" };

  switch (targetType) {
    case "PRODUCT": {
      const [item, business] = await Promise.all([
        unscopedDb.inventoryItem.findFirst({ where: { id: targetId, businessId } }),
        unscopedDb.business.findUnique({ where: { id: businessId }, select: { qrShowPrice: true, currency: true } }),
      ]);
      if (!item) return { kind: "not_found" };
      return {
        kind: "product",
        name: item.name,
        sku: item.sku,
        category: item.category,
        metalType: item.metalType,
        metalPurity: item.metalPurity,
        gemstoneType: item.gemstoneType,
        caratWeight: item.caratWeight,
        clarity: item.clarity,
        cut: item.cut,
        details: { color: item.color, origin: item.origin, treatment: item.treatment, dimensionsMm: item.dimensionsMm },
        certification: item.certification,
        images: item.images,
        price: business?.qrShowPrice && item.sellingPrice > 0 ? askingPrice(item, asCurrency(business.currency)) : null,
      };
    }
    case "GEMSTONE": {
      const gem = await unscopedDb.orderGemstoneSpec.findFirst({ where: { id: targetId, businessId } });
      if (!gem) return { kind: "not_found" };
      return {
        kind: "gemstone",
        gemstoneType: gem.gemstoneType,
        caratWeight: gem.caratWeight,
        cut: gem.cut,
        color: gem.color,
        clarity: gem.clarity,
        origin: gem.origin,
        treatment: gem.treatment,
        certificateNumber: gem.certificateNumber,
        verified: gem.verified,
        photos: gem.photos,
      };
    }
    case "CERTIFICATE": {
      const cert = await unscopedDb.goldCertificate.findFirst({ where: { id: targetId, businessId } });
      if (!cert) return { kind: "not_found" };
      return {
        kind: "certificate",
        certificateNumber: cert.certificateNumber,
        issuingAuthority: cert.issuingAuthority,
        goldSpecification: cert.goldSpecification,
        verificationStatus: cert.verificationStatus,
      };
    }
    case "BOUTIQUE": {
      const branch = await unscopedDb.branch.findFirst({ where: { id: targetId, businessId } });
      if (!branch) return { kind: "not_found" };
      return {
        kind: "boutique",
        name: branch.name,
        address: branch.address,
        phone: branch.phone,
        latitude: branch.latitude,
        longitude: branch.longitude,
      };
    }
    case "TRAVEL_EXPERIENCE": {
      const tour = await unscopedDb.tour.findFirst({ where: { id: targetId, businessId } });
      if (!tour) return { kind: "not_found" };
      return {
        kind: "tour",
        title: tour.title,
        description: tour.description,
        destination: tour.destination,
        durationMinutes: tour.durationMinutes,
        priceAdult: tour.priceAdult,
        currency: tour.currency,
        images: tour.images,
      };
    }
    default:
      return { kind: "not_found" };
  }
}

/**
 * Server-side defense-in-depth: the create/edit forms only ever submit a targetId drawn
 * from the list matching the selected targetType, but this confirms that pairing still
 * holds at submit time (not stale, not tampered with) instead of trusting the client.
 */
export async function targetExists(targetType: QRTargetType, targetId: string): Promise<boolean> {
  switch (targetType) {
    case "PRODUCT":
      return (await db.inventoryItem.count({ where: { id: targetId } })) > 0;
    case "GEMSTONE":
      return (await db.orderGemstoneSpec.count({ where: { id: targetId } })) > 0;
    case "CERTIFICATE":
      return (await db.goldCertificate.count({ where: { id: targetId } })) > 0;
    case "BOUTIQUE":
      return (await db.branch.count({ where: { id: targetId } })) > 0;
    case "TRAVEL_EXPERIENCE":
      return (await db.tour.count({ where: { id: targetId } })) > 0;
    default:
      return false;
  }
}

/** Hashed, never the raw address — enough to de-duplicate/estimate unique scanners without storing anyone's real IP. */
export function hashIp(ip: string) {
  return crypto.createHash("sha256").update(ip).digest("hex").slice(0, 16);
}
