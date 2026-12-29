"use server";

import { askAboutPrinted, lookupUrl } from "@/lib/gemlabCheck";
import { certificateTypeLabel, isRenderableVerificationUrl } from "@/lib/gemlabContract";
import { isMarketplaceHost } from "@/lib/storefront";
import { formatDate } from "@/lib/utils";
import { tooMany, visitor } from "@/lib/visitorLimit";

export type VerifyAnswer =
  | { state: "problem"; text: string }
  | { state: "unknown" }
  | { state: "found"; standing: "valid" | "amended" | "replaced" | "withdrawn"; number: string; lab: string; typeLabel: string | null; issuedOn: string | null; facts: [string, string][]; url: string | null };

/** Public: asks only the lab's own open check, and tells nothing that isn't printed on the certificate. */
export async function verifyCertificate(typed: string): Promise<VerifyAnswer> {
  if (!(await isMarketplaceHost())) return { state: "problem", text: "This page is on the marketplace only." };
  const code = String(typed ?? "").slice(0, 500);
  if (!code.trim()) return { state: "problem", text: "Scan the QR, or type the certificate's number." };
  if (tooMany(`verify:${await visitor()}`, 40)) return { state: "problem", text: "That's a lot of certificates in one hour. Please try again a little later." };
  const answer = await askAboutPrinted(code);
  if (answer.state === "off") return { state: "problem", text: "This opens soon. Until then, look the certificate up on its lab's own website." };
  if (answer.state === "unreadable") return { state: "problem", text: "That isn't a certificate's QR or number. Try again, or type the number as it is printed." };
  if (answer.state === "busy") return { state: "problem", text: "The lab's system didn't answer. Please try again in a minute." };
  if (answer.state === "unknown") return { state: "unknown" };

  const { check } = answer;
  const subject = check.certificate?.subject;
  const url = lookupUrl(check.certificateNumber, code.trim());
  const facts: [string, string | null | undefined][] = subject
    ? [
        ["Stone", subject.kind === "GEMSTONE" ? [...new Set([subject.variety, subject.species].filter(Boolean))].join(", ") : null],
        ["Piece", subject.kind === "JEWELLERY" ? subject.description : null],
        ["Weight", subject.weightCarats ? `${subject.weightCarats} ct` : check.grossWeightG ? `${check.grossWeightG} g` : null],
        ["Colour", subject.color],
        ["Shape", subject.shape],
        ["Treatment", subject.treatment],
        ["Origin", subject.origin],
      ]
    : [];
  return {
    state: "found",
    standing: ({ ISSUED: "valid", AMENDED: "amended", SUPERSEDED: "replaced", REVOKED: "withdrawn" } as const)[check.status],
    number: check.certificateNumber,
    lab: check.laboratoryName,
    typeLabel: check.certificate ? certificateTypeLabel(check.certificate.type) : null,
    issuedOn: check.certificate?.issuedAt ? formatDate(check.certificate.issuedAt) : null,
    facts: facts.filter((f): f is [string, string] => Boolean(f[1])),
    url: isRenderableVerificationUrl(url) ? url : null,
  };
}
