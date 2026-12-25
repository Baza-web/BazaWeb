import type { MarketOrderNote, MarketParty } from "@prisma/client";
import { formatDateTime } from "@/lib/utils";

/** What happened and what was written, oldest first, the same for both sides. */
export function OrderNotes({ notes, reader, shopName, buyerName, muted }: { notes: MarketOrderNote[]; reader: MarketParty; shopName: string; buyerName: string; muted: string }) {
  const who = (author: MarketParty) => (author === reader ? "You" : author === "SELLER" ? shopName : buyerName);
  return (
    <ol className="space-y-3">
      {notes.map((n) => (
        <li key={n.id} className={n.event ? "" : `max-w-[92%] border-l-4 py-1 pl-3 ${n.author === reader ? "border-current" : "border-amber-500"}`}>
          <p className={`text-[13px] ${muted}`}>
            <span className="[overflow-wrap:anywhere]">{who(n.author)}</span>, <time dateTime={n.createdAt.toISOString()}>{formatDateTime(n.createdAt)}</time>
          </p>
          <p className={`whitespace-pre-line leading-relaxed [overflow-wrap:anywhere] ${n.event ? "font-semibold" : ""}`}>{n.body}</p>
        </li>
      ))}
    </ol>
  );
}
