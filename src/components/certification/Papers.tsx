import { PapersCard } from "./PapersCard";
import type { ActiveSession } from "@/lib/auth";
import { gemLabApiConfigured } from "@/lib/gemlabApi";
import { papersOfPiece } from "@/lib/papers";
import { canViewCertification } from "@/lib/rbac";
import { canChangePapers } from "@/lib/stoneReports";

type Piece = Parameters<typeof papersOfPiece>[1] & { branchId: string };

/** The papers of a piece, on its own page in a shop and in the stock. */
export async function Papers({ session, item }: { session: ActiveSession; item: Piece }) {
  if (!canViewCertification(session.roles)) return null;
  const { certificates, reports } = await papersOfPiece(session, item);
  return <PapersCard itemId={item.id} certificates={certificates} reports={reports} labsOn={gemLabApiConfigured()} canChange={canChangePapers(session, item)} />;
}
