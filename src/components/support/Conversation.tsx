import type { SupportAuthor } from "@prisma/client";
import { formatDateTime } from "@/lib/utils";

type Message = { id: string; author: SupportAuthor; body: string; createdAt: Date };

/** The messages of one ticket. `side` is whose screen this is: their own messages stand on the right. */
export function Conversation({ messages, side, customerName }: { messages: Message[]; side: "customer" | "owner"; customerName: string }) {
  const nameOf = (author: SupportAuthor) =>
    author === "CUSTOMER" ? (side === "customer" ? "You" : customerName) : author === "OWNER" ? (side === "owner" ? "You" : "Our team") : "Assistant (automatic)";
  return (
    <ol className="space-y-4">
      {messages.map((m) => {
        const mine = side === "customer" ? m.author === "CUSTOMER" : m.author !== "CUSTOMER";
        return (
          <li key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-[88%] rounded-2xl px-4 py-3 ${mine ? "bg-brand-50" : "border border-stone-200 bg-white"}`}>
              <p className="text-xs font-medium text-stone-600">
                {nameOf(m.author)} <span className="font-normal">· {formatDateTime(m.createdAt)}</span>
              </p>
              <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-ink-900 [overflow-wrap:anywhere]">{m.body}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
