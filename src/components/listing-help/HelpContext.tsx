"use client";

import { createContext, useContext, useState, type ReactNode } from "react";

/** The piece the help is for: one that exists, or the mark of a form for a new one. */
export type HelpOn = { itemId: string } | { key: string };
export type Help = {
  on: HelpOn;
  /** Words a seller reads: "97 of 100 stones left this month". */
  left: string;
  /** May it be used for this piece: counted already, or a stone is left. */
  open: boolean;
  counted: boolean;
  /** Can the server write words at all (an AI key is set)? */
  words: boolean;
  /** Ordering more: for the owner of a shop we have approved. */
  order: "can" | "asked" | "no";
};
type Shared = Help & { update: (next: Partial<Pick<Help, "left" | "open" | "counted" | "order">>) => void };

const Context = createContext<Shared | null>(null);

/** Shares what is left between the photos and the words of one form: they are one stone. */
export function HelpProvider({ help, children }: { help: Help; children: ReactNode }) {
  const [now, setNow] = useState(help);
  return <Context.Provider value={{ ...now, update: (next) => setNow((was) => ({ ...was, ...next })) }}>{children}</Context.Provider>;
}

/** Null where the form has no helper. */
export const useHelp = () => useContext(Context);
