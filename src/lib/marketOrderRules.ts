import type { MarketOrderStatus, MarketParty } from "@prisma/client";

/**
 * Who may do what with a marketplace order, and when. Plain rules without a
 * database, used by the pages (which buttons to show) and again by
 * src/lib/marketOrders.ts before anything is saved.
 */
export const ANSWER_DAYS = 3;
/** Offers one buyer may make for the same piece, answered or not. */
export const TRIES_PER_PIECE = 3;
/** Orders one buyer may have open at a time. */
export const MOST_OPEN = 10;
export const MOST_NOTES = 40;
export const NOTE_LENGTH = 1000;
export const MOST_MONEY = 1_000_000_000;

export type OrderState = {
  status: MarketOrderStatus;
  answerBy: Date;
  buyerSaysPaidAt: Date | null;
  paidAt: Date | null;
  /** Paid at the marketplace's own checkout (marketCheckout.ts), not straight to the shop. */
  throughUs?: boolean;
  /** The buyer has placed the payment there; without paidAt the money is still on its way. */
  payOrderName?: string | null;
  refundedAt?: Date | null;
  sentAt?: Date | null;
  shopPaidAt?: Date | null;
  problemAt?: Date | null;
  problemClosedAt?: Date | null;
};

export type SellerMove = "accept" | "counter" | "decline" | "paid" | "sent" | "cancel";
export type BuyerMove = "agree" | "cancel" | "pay" | "problem" | "says-paid" | "arrived";

/** Nobody answered in time. Worked out when looked at, so it needs no clock running anywhere. */
export const lapsed = (o: OrderState, now = new Date()) => (o.status === "ASKED" || o.status === "COUNTERED") && o.answerBy <= now;

export const isOver = (o: OrderState, now = new Date()) => o.status === "DECLINED" || o.status === "CANCELLED" || o.status === "RECEIVED" || lapsed(o, now);

export function sellerMay(o: OrderState, move: SellerMove, now = new Date()): boolean {
  if (lapsed(o, now)) return false;
  switch (move) {
    case "accept":
    case "counter":
      return o.status === "ASKED";
    case "decline":
      return o.status === "ASKED" || o.status === "COUNTERED";
    case "paid":
      return !o.throughUs && (o.status === "ACCEPTED" || o.status === "SENT") && !o.paidAt;
    case "sent": // money at our checkout is seen by itself, so nothing leaves before it
      return o.status === "ACCEPTED" && (!o.throughUs || (!!o.paidAt && !o.refundedAt));
    case "cancel":
      return o.status === "ACCEPTED";
  }
}

/** After sending. */
export const DAYS_TO_COMPLAIN = 60;
/** The buyer said that something is wrong, and nobody has settled it yet. */
export const isHeld = (o: { problemAt?: Date | null; problemClosedAt?: Date | null }) => !!o.problemAt && !o.problemClosedAt;

export function buyerMay(o: OrderState, move: BuyerMove, now = new Date()): boolean {
  if (lapsed(o, now)) return false;
  const paid = !!(o.buyerSaysPaidAt || o.paidAt || o.payOrderName);
  switch (move) {
    case "agree":
      return o.status === "COUNTERED";
    case "cancel": // once money has moved, the two settle it by writing to each other
      return o.status === "ASKED" || o.status === "COUNTERED" || (o.status === "ACCEPTED" && !paid);
    case "pay":
      return !!o.throughUs && o.status === "ACCEPTED" && !paid;
    case "problem":
      return !!o.throughUs && !!o.paidAt && !o.refundedAt && !isHeld(o) && (o.status === "ACCEPTED" || o.status === "SENT" || o.status === "RECEIVED") && (!o.sentAt || now.getTime() < o.sentAt.getTime() + DAYS_TO_COMPLAIN * 24 * 60 * 60 * 1000);
    case "says-paid":
      return !o.throughUs && (o.status === "ACCEPTED" || o.status === "SENT") && !paid;
    case "arrived":
      return o.status === "SENT";
  }
}

/** The two can write while the order is alive, and after it is done: that is when a problem shows. */
export const mayWrite = (o: OrderState, now = new Date()) => o.status === "RECEIVED" || o.status === "CANCELLED" || !isOver(o, now);

/** Phone and address are the buyer's own until there is an agreement. */
export const shopSeesAddress = (o: { status: MarketOrderStatus; acceptedAt: Date | null }) => o.acceptedAt !== null && o.status !== "DECLINED" && o.status !== "CANCELLED";

export type Words = { title: string; text: string; tone: "act" | "wait" | "good" | "over" };

/** Where the order stands, said to the one who is reading. */
export function stateWords(o: OrderState & { isOffer: boolean }, reader: MarketParty, now = new Date()): Words {
  const buyer = reader === "BUYER";
  if (lapsed(o, now)) {
    const sellerSlow = o.status === "ASKED";
    if (buyer) return { title: "No answer in time", text: sellerSlow ? "The shop didn't answer, so this is closed and you owe nothing. You can ask again, or look at other pieces." : "The time to answer the shop's price is over, so this is closed. You owe nothing.", tone: "over" };
    return { title: "Closed: no answer in time", text: sellerSlow ? "You didn't answer in time. The buyer can order it again." : "The buyer didn't answer your price in time.", tone: "over" };
  }
  if (o.throughUs && o.refundedAt) return { title: "The money went back", text: buyer ? "We have given your money back, the way you paid. Your bank can need some days to show it." : "The buyer got the money back from us.", tone: "over" };
  if (isHeld(o)) return { title: buyer ? "We are looking into it" : "The buyer says something is wrong", text: buyer ? `You told us that something is wrong. ${o.shopPaidAt ? "We talk to the shop and" : "We keep your money until it is settled, and we"} write to you.` : `${o.shopPaidAt ? "Until it is settled, you are paid later for your other sales" : "We keep the money until it is settled"}. Write to the buyer below and try to put it right.`, tone: buyer ? "wait" : "act" };
  switch (o.status) {
    case "ASKED":
      if (buyer) return { title: o.isOffer ? "Your offer is with the shop" : "Your order is with the shop", text: `They have ${ANSWER_DAYS} days to answer. Don't pay anything yet.`, tone: "wait" };
      return { title: o.isOffer ? "New offer: your answer, please" : "New order: your answer, please", text: "Say yes, name another price, or say no.", tone: "act" };
    case "COUNTERED":
      if (buyer) return { title: "The shop named another price", text: "Look at the price and the delivery cost, then agree or leave it. You owe nothing until you agree.", tone: "act" };
      return { title: "Waiting for the buyer", text: "They are looking at the price you named.", tone: "wait" };
    case "ACCEPTED":
      if (o.throughUs) {
        if (o.paidAt) return buyer ? { title: "Paid", text: "We have your money. The shop sends the piece now.", tone: "wait" } : { title: "Paid: send it now", text: "We have the buyer's money. Tell the buyer here when the piece is on its way; you get your part after it has arrived.", tone: "act" };
        if (o.payOrderName) return buyer ? { title: "We are waiting for your money", text: "You have placed the payment. A bank transfer can take a few days. The piece stays kept for you.", tone: "wait" } : { title: "The money is on its way to us", text: "The buyer has placed the payment. Don't send the piece yet: we tell you when the money is here.", tone: "wait" };
        return buyer ? { title: "Agreed: it is kept for you", text: "Pay with the button below. After that the shop sends it.", tone: "act" } : { title: "Agreed: waiting for the money", text: "The buyer pays at our checkout. The piece is kept for them. Don't send it yet: we tell you when it is paid.", tone: "wait" };
      }
      if (o.paidAt) return buyer ? { title: "Paid", text: "The shop has your money and will send the piece.", tone: "wait" } : { title: "Paid: send it now", text: "Tell the buyer here when it is on its way.", tone: "act" };
      if (o.buyerSaysPaidAt) return buyer ? { title: "You said you have paid", text: "The shop checks that the money has arrived, then sends the piece.", tone: "wait" } : { title: "The buyer says they have paid", text: "Look in your own account first. Then mark the money as arrived.", tone: "act" };
      return buyer ? { title: "Agreed: it is kept for you", text: "Pay the shop the way they wrote below, then tell them here.", tone: "act" } : { title: "Agreed: waiting for the money", text: "The piece is kept for this buyer. Nobody else can buy it.", tone: "wait" };
    case "SENT":
      return buyer ? { title: "On its way to you", text: "Tell the shop here when it has arrived.", tone: "wait" } : { title: "Sent", text: "The buyer tells you here when it has arrived.", tone: "wait" };
    case "RECEIVED":
      return { title: "Done", text: buyer ? "You have the piece. Enjoy it!" : "The buyer has the piece.", tone: "good" };
    case "DECLINED":
      return { title: "The shop said no", text: buyer ? "You owe nothing. You can make another offer, or look at other pieces." : "The buyer has been told.", tone: "over" };
    case "CANCELLED":
      if (o.throughUs) {
        if (o.paidAt) return { title: "Cancelled", text: buyer ? "You get your money back from us, the way you paid." : "We give the buyer the money back.", tone: "over" };
        return { title: "Cancelled", text: buyer ? "You owe nothing. If you had just paid, write to us with the button below." : "The buyer has been told.", tone: "over" };
      }
      return { title: "Cancelled", text: buyer ? "If you have paid already, write to the shop below." : "If the buyer has paid already, send the money back and tell them below.", tone: "over" };
  }
}

/** An amount of money as people type it: "1,200", "1 200.50", "950". Null when it isn't one. */
export function typedMoney(typed: string): number | null {
  const plain = typed.trim().replace(/[\s,](?=\d{3}(\D|$))/g, "").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(plain)) return null;
  const n = Number(plain);
  return n <= MOST_MONEY ? n : null;
}
