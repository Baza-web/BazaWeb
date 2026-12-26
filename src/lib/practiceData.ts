import type { Prisma } from "@prisma/client";
import type { CurrencyCode } from "./currency";
import { attendanceDays, leaveDays, payrollFigures } from "./payrollMath";
import { round2 } from "./utils";

/**
 * Everything in a practice account (src/lib/practice.ts): about half a year of
 * a small jewellery shop that doesn't exist. Pure, so a test can prove that the
 * books balance and the stock adds up. The same day and currency always give
 * the same shop.
 *
 * Nobody here can be reached by mistake: emails are at example.com and phone
 * numbers are +1 202 555 01xx, both reserved for made-up people.
 *
 * Journal lines follow src/lib/ledger.ts (postSaleJournalEntry,
 * postExpenseJournalEntry); change them together.
 */
export type PracticeInput = { businessId: string; ownerId: string; mainBranchId: string; currency: CurrencyCode; now: Date; newId: () => string; timeZone?: string };

const DAY = 86_400_000;

/** Made-up prices are written for rupees and only scaled, so they look normal in each currency. Not an exchange rate. */
const SCALE: Record<CurrencyCode, number> = { LKR: 1, JPY: 1, INR: 1 / 2, THB: 1 / 5, HKD: 1 / 12, CNY: 1 / 15, AED: 1 / 25, SGD: 1 / 70, AUD: 1 / 70, USD: 1 / 100, EUR: 1 / 100, GBP: 1 / 100, CHF: 1 / 100 };

type Piece = [sku: string, name: string, category: Prisma.InventoryItemCreateManyInput["category"], cost: number, price: number, more?: Partial<Prisma.InventoryItemCreateManyInput>];

/** Sold again and again: name, cost, price, then how many are left at the end. */
const LINES: [Piece, left: number][] = [
  [["SS-101", "Silver Stud Earrings", "EARRING", 2_400, 4_500, { metalType: "Silver", metalPurity: "925" }], 34],
  [["SS-102", "Pearl Drop Earrings", "EARRING", 6_500, 12_000, { metalType: "Silver", metalPurity: "925", gemstoneType: "Pearl" }], 18],
  [["SS-103", "Silver Chain 18 inch", "NECKLACE", 5_200, 9_800, { metalType: "Silver", metalPurity: "925" }], 21],
  [["SS-104", "Charm Bracelet", "BRACELET", 4_800, 9_000, { metalType: "Silver", metalPurity: "925" }], 4],
  [["SS-105", "Gold Plated Bangle", "BANGLE", 3_900, 7_500, { metalType: "Gold plated" }], 26],
  [["SS-106", "Birthstone Pendant", "PENDANT", 8_500, 16_000, { metalType: "Silver", metalPurity: "925" }], 12],
  [["SS-107", "Name Necklace", "NECKLACE", 9_500, 18_500, { metalType: "Silver", metalPurity: "925" }], 9],
  [["SS-108", "Baby Bangle", "BANGLE", 3_200, 6_000, { metalType: "Silver", metalPurity: "925" }], 3],
  [["SS-109", "Moonstone Ring", "RING", 7_800, 14_500, { metalType: "Silver", metalPurity: "925", gemstoneType: "Moonstone" }], 15],
  [["SS-110", "Jewellery Cleaning Kit", "OTHER", 900, 1_900], 40],
];

/** One of each. The first ones are sold during the half year, the rest are still in the shop. */
const ONE_OFFS: Piece[] = [
  ["GR-201", "Blue Sapphire Ring", "RING", 145_000, 238_000, { metalType: "Gold", metalPurity: "18K", gemstoneType: "Blue Sapphire", caratWeight: 1.52, grossWeightG: 4.1 }],
  ["GR-202", "Ruby Cluster Ring", "RING", 98_000, 165_000, { metalType: "Gold", metalPurity: "18K", gemstoneType: "Ruby", caratWeight: 0.92, grossWeightG: 3.8 }],
  ["GN-203", "Gold Rope Necklace", "NECKLACE", 176_000, 254_000, { metalType: "Gold", metalPurity: "22K", grossWeightG: 11.2 }],
  ["GB-204", "Diamond Tennis Bracelet", "BRACELET", 212_000, 348_000, { metalType: "Gold", metalPurity: "18K", gemstoneType: "Diamond", caratWeight: 2.1 }],
  ["GE-205", "Emerald Drop Earrings", "EARRING", 84_000, 142_000, { metalType: "Gold", metalPurity: "18K", gemstoneType: "Emerald", caratWeight: 1.1 }],
  ["GR-206", "Engagement Ring", "RING", 188_000, 312_000, { metalType: "Gold", metalPurity: "18K", gemstoneType: "Diamond", caratWeight: 0.71 }],
  ["GB-207", "Peacock Gold Bangle", "BANGLE", 156_000, 224_000, { metalType: "Gold", metalPurity: "22K", grossWeightG: 9.6 }],
  ["GP-208", "Padparadscha Pendant", "PENDANT", 118_000, 198_000, { metalType: "Gold", metalPurity: "18K", gemstoneType: "Padparadscha Sapphire", caratWeight: 1.05 }],
  ["GR-209", "Wedding Band Pair", "RING", 134_000, 206_000, { metalType: "Gold", metalPurity: "18K", grossWeightG: 8.4 }],
  ["GE-210", "Diamond Halo Studs", "EARRING", 92_000, 158_000, { metalType: "Gold", metalPurity: "18K", gemstoneType: "Diamond", caratWeight: 0.6 }],
  ["GN-211", "Sapphire Line Necklace", "NECKLACE", 168_000, 276_000, { metalType: "Gold", metalPurity: "18K", gemstoneType: "Blue Sapphire", caratWeight: 3.4 }],
  ["GR-212", "Star Sapphire Ring", "RING", 76_000, 128_000, { metalType: "Silver", metalPurity: "925", gemstoneType: "Star Sapphire", caratWeight: 4.2 }],
  ["GR-213", "Cornflower Sapphire Ring", "RING", 152_000, 249_000, { metalType: "Gold", metalPurity: "18K", gemstoneType: "Blue Sapphire", caratWeight: 1.61 }],
  ["GP-214", "Alexandrite Pendant", "PENDANT", 126_000, 212_000, { metalType: "Gold", metalPurity: "18K", gemstoneType: "Alexandrite", caratWeight: 0.88 }],
  ["GE-215", "Ruby Flower Earrings", "EARRING", 88_000, 146_000, { metalType: "Gold", metalPurity: "18K", gemstoneType: "Ruby", caratWeight: 1.3 }],
  ["GB-216", "Gold Mesh Bracelet", "BRACELET", 164_000, 238_000, { metalType: "Gold", metalPurity: "22K", grossWeightG: 10.1 }],
  ["GN-217", "Tsavorite Necklace", "NECKLACE", 108_000, 182_000, { metalType: "Gold", metalPurity: "18K", gemstoneType: "Tsavorite", caratWeight: 1.9 }],
  ["LS-218", "Yellow Sapphire 3.05 ct", "LOOSE_STONE", 96_000, 158_000, { gemstoneType: "Yellow Sapphire", caratWeight: 3.05, cut: "Oval" }],
  ["LS-219", "Spinel 2.40 ct", "LOOSE_STONE", 72_000, 124_000, { gemstoneType: "Spinel", caratWeight: 2.4, cut: "Cushion" }],
  ["LS-220", "Blue Sapphire 2.12 ct", "LOOSE_STONE", 185_000, 296_000, { gemstoneType: "Blue Sapphire", caratWeight: 2.12, cut: "Oval" }],
  ["LS-221", "Aquamarine 4.10 ct", "LOOSE_STONE", 58_000, 94_000, { gemstoneType: "Aquamarine", caratWeight: 4.1, cut: "Emerald" }],
  ["LS-222", "Pink Tourmaline 1.85 ct", "LOOSE_STONE", 41_000, 69_000, { gemstoneType: "Tourmaline", caratWeight: 1.85, cut: "Pear" }],
];
const ONE_OFFS_SOLD = 12;

const STAFF = [
  { name: "Nadeesha Perera", role: "MANAGER", salary: 88_000 },
  { name: "Kasun Fernando", role: "SALES", salary: 58_000 },
  { name: "Ishara Silva", role: "SALES", salary: 54_000 },
  { name: "Ruwan Jayasuriya", role: "ACCOUNTANT", salary: 64_000 },
  { name: "Chamara Bandara", role: "CRAFTSMAN", salary: 72_000 },
] as const;

/** How often each group buys: visits counted in days before today. */
const CUSTOMERS: { names: string[]; visits: number[]; oneOffs: number }[] = [
  { names: ["Amaya Wickramasinghe", "Dilani Gunawardena", "Sahan de Mel", "Farah Nazeer"], visits: [148, 111, 72, 38, 9], oneOffs: 1 }, // best customers
  { names: ["Tharindu Alwis", "Priya Raman", "Hannah Cole", "Michael Tan"], visits: [146, 121, 102], oneOffs: 1 }, // slipping away
  { names: ["Kavindi Herath", "Omar Hussain", "Sofia Marino", "Janaka Ratnayake", "Lina Haddad", "Ravi Menon"], visits: [84, 33], oneOffs: 0 },
  { names: ["Nethmi Jayawardena", "Daniel Weber", "Aisha Rahman", "Shenal Dias"], visits: [17], oneOffs: 1 }, // new
];
const LEADS = ["Grace Lim", "Dinesh Kumar"];

/** A gem fair that is on now: what was sold there on each day, and what is still on the table. All from the main shop. */
const FAIR = { name: "City Gem Fair", place: "Hall 2, stand 14", sold: [["LS-221", -2, 14], ["LS-222", -1, 16]] as [sku: string, day: number, hour: number][], there: ["GR-213", "LS-218", "LS-219"] };

/** Goods on approval: with whom, days since they left, days until they are due back, and the lines. Main shop only. */
const ON_APPROVAL: { broker?: number; customer?: number; out: number; due: number; lines: [sku: string, quantity: number, returned: number][] }[] = [
  { broker: 0, out: -26, due: -5, lines: [["GN-217", 1, 0]] }, // late
  { broker: 1, out: -8, due: 6, lines: [["SS-101", 10, 3]] },
  { customer: 2, out: -3, due: 4, lines: [["GP-214", 1, 0]] },
];

const MONTHLY_BILLS: [category: string, description: string, day: number, amount: number][] = [
  ["Rent", "Shop rent", 1, 85_000],
  ["Utilities", "Electricity, water and internet", 8, 17_500],
  ["Marketing", "Social media adverts", 12, 24_000],
  ["Packaging", "Gift boxes and ribbon", 15, 9_500],
  ["Transportation", "Deliveries", 20, 7_200],
  ["Bank charges", "Card machine and bank fees", 27, 3_100],
];

const ACCOUNTS_USED = { cash: "1000", receivable: "1100", stock: "1200", capital: "3000", sales: "4000", cost: "5005" };
const EXPENSE_ACCOUNT: Record<string, string> = { Rent: "5010", Marketing: "5020", Transportation: "5030", Utilities: "5040", Packaging: "5050", "Bank charges": "5080", Payroll: "5000", "Purchase order": ACCOUNTS_USED.stock };

export function practiceData({ businessId, ownerId, mainBranchId, currency, now, newId, timeZone = process.env.NEXT_PUBLIC_TIMEZONE || "Asia/Colombo" }: PracticeInput) {
  // Chance, but the same every time.
  let seed = 20_261_225;
  const chance = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
  const between = (low: number, high: number) => low + Math.floor(chance() * (high - low + 1));
  const pick = <T>(list: readonly T[]) => list[Math.floor(chance() * list.length)];

  /** A round price in this currency: 68,000 rupees, 680 dollars. */
  const money = (rupees: number) => {
    const raw = rupees * SCALE[currency];
    const step = raw >= 1_000 ? 50 : raw >= 100 ? 5 : raw >= 10 ? 1 : 0.5;
    return round2(Math.max(Math.round(raw / step) * step, currency === "JPY" ? 1 : 0.5));
  };

  // The shop's own calendar. `day(-1)` is yesterday as a date; `at(-1, 14, 30)` is yesterday at half past two in the shop.
  const wall = new Date(`${new Intl.DateTimeFormat("sv-SE", { timeZone, dateStyle: "short", timeStyle: "medium" }).format(now).replace(" ", "T")}Z`);
  const ahead = Math.round((wall.getTime() - now.getTime()) / 60_000) * 60_000;
  const today = Date.UTC(wall.getUTCFullYear(), wall.getUTCMonth(), wall.getUTCDate());
  const day = (offset: number) => new Date(today + offset * DAY);
  const at = (offset: number, hour: number, minute = 0) => new Date(today + offset * DAY + (hour * 60 + minute) * 60_000 - ahead);
  const closed = (offset: number) => day(offset).getUTCDay() === 0; // Sundays
  const monthStart = (back: number) => Date.UTC(wall.getUTCFullYear(), wall.getUTCMonth() - back, 1);
  const offsetOf = (time: number) => Math.round((time - today) / DAY);
  const start = offsetOf(monthStart(5));
  const openDay = (offset: number) => (closed(offset) ? offset - 1 : offset);

  const base = { businessId };
  const secondBranchId = newId();
  const branches: Prisma.BranchCreateManyInput[] = [{ ...base, id: secondBranchId, name: "Lake Road", createdAt: at(start, 8) }];

  const staff: Prisma.StaffCreateManyInput[] = STAFF.map((s, i) => ({
    ...base,
    id: newId(),
    name: s.name,
    email: `${s.name.split(" ")[0].toLowerCase()}@example.com`,
    passwordHash: "!", // matches no password: nobody can sign in as these people
    role: s.role,
    branchId: i === 2 ? secondBranchId : mainBranchId,
    baseSalary: money(s.salary),
    employmentType: "FULL_TIME",
    dateOfJoining: day(start - 200 + i * 40),
    createdAt: at(start, 8),
  }));
  const [manager, kasun, ishara, accountant, craftsman] = staff.map((s) => s.id!);
  const sellerAt = (branchId: string) => (branchId === secondBranchId ? ishara : chance() < 0.75 ? kasun : manager);

  let phone = 100;
  const customer = (name: string, joined: number, more: Partial<Prisma.CustomerCreateManyInput> = {}): Prisma.CustomerCreateManyInput => ({
    ...base,
    id: newId(),
    name,
    phone: `+1 202 555 0${phone++}`,
    email: `${name.toLowerCase().replace(/ /g, ".")}@example.com`,
    branchId: mainBranchId,
    createdAt: at(joined, 11),
    ...more,
  });
  const customers: Prisma.CustomerCreateManyInput[] = [];

  // ---- Stock. How many of each line there were at the start is worked out from what was sold.
  const items: Prisma.InventoryItemCreateManyInput[] = [];
  const addItem = ([sku, name, category, cost, price, more]: Piece, quantity: number, branchId: string, joined: number, lowStockAt: number) => {
    const item: Prisma.InventoryItemCreateManyInput = { ...base, id: newId(), sku, name, category, costPrice: money(cost), sellingPrice: money(price), quantity, lowStockAt, branchId, createdAt: at(joined, 9), ...more };
    items.push(item);
    return item;
  };
  const lines = LINES.map(([piece, left], i) => addItem(piece, left, i % 4 === 3 ? secondBranchId : mainBranchId, start, 5));
  const oneOffs = ONE_OFFS.map((piece, i) => addItem(piece, 1, i % 5 === 4 ? secondBranchId : mainBranchId, i < ONE_OFFS_SOLD ? start : start + (i - ONE_OFFS_SOLD) * 12, 0));
  const soldOf = new Map<string, number>();

  // ---- The books.
  const entries: (Prisma.JournalEntryCreateManyInput & { lines: { code: string; debit: number; credit: number }[] })[] = [];
  const post = (date: Date, description: string, postings: [code: string, debit: number, credit: number][], more: Partial<Prisma.JournalEntryCreateManyInput>) =>
    entries.push({ ...base, id: newId(), entryNumber: "", date, createdAt: date, description, createdById: ownerId, branchId: mainBranchId, ...more, lines: postings.filter(([, d, c]) => d > 0 || c > 0).map(([code, debit, credit]) => ({ code, debit: round2(debit), credit: round2(credit) })) });

  // ---- Sales.
  const sales: Prisma.SaleCreateManyInput[] = [];
  const saleItems: Prisma.SaleItemCreateManyInput[] = [];
  const payments: Prisma.SalePaymentCreateManyInput[] = [];
  const ledger: Prisma.LedgerEntryCreateManyInput[] = [];
  const movements: Prisma.StockMovementCreateManyInput[] = [];
  type Basket = { when: Date; customer?: Prisma.CustomerCreateManyInput; pieces: [Prisma.InventoryItemCreateManyInput, number][]; paidShare: number; discount: number; boothId?: string };
  const baskets: Basket[] = [];
  // Today's sales are between opening and now, so there are some to show once the shop has been open for a while.
  const openFor = Math.min((now.getTime() - at(0, 9, 30).getTime()) / 60_000, 480);
  const shopTime = (offset: number) => (offset === 0 && openFor > 30 ? at(0, 9, 30 + between(0, Math.floor(openFor) - 1)) : at(offset, between(10, 17), between(0, 59)));
  const smallThings = (branchId: string): Basket["pieces"] => {
    const here = lines.filter((l) => l.branchId === branchId);
    const chosen = new Map<Prisma.InventoryItemCreateManyInput, number>();
    for (let i = between(1, 3); i > 0; i--) chosen.set(pick(here), chance() < 0.2 ? 2 : 1);
    return [...chosen];
  };

  const toSell = oneOffs.slice(0, ONE_OFFS_SOLD);
  let person = 0;
  for (const group of CUSTOMERS) {
    for (const name of group.names) {
      const shift = (person++ * 3) % 8;
      const visits = group.visits.map((v) => Math.max(openDay(-v - shift), openDay(start + 6)));
      const c = customer(name, visits[0]);
      customers.push(c);
      visits.forEach((offset, i) => {
        const special = i === visits.length - 1 && group.oneOffs > 0 ? toSell.shift() : undefined;
        const branchId = special?.branchId ?? mainBranchId;
        baskets.push({ when: shopTime(offset), customer: c, pieces: special ? [[special, 1]] : smallThings(branchId), paidShare: 1, discount: special && chance() < 0.4 ? 0.05 : 0 });
      });
    }
  }
  customers.push(...LEADS.map((name, i) => customer(name, -6 + i * 3, { stage: "LEAD" })));
  // Someone has a birthday soon.
  customers[1].birthday = new Date(Date.UTC(1991, day(4).getUTCMonth(), day(4).getUTCDate()));
  customers[8].birthday = new Date(Date.UTC(1986, day(11).getUTCMonth(), day(11).getUTCDate()));

  for (let offset = start; offset <= 0; offset++) {
    if (closed(offset)) continue;
    const saturday = day(offset).getUTCDay() === 6;
    for (let i = between(saturday ? 2 : 1, saturday ? 5 : 3); i > 0; i--) baskets.push({ when: shopTime(offset), pieces: smallThings(chance() < 0.7 ? mainBranchId : secondBranchId), paidShare: 1, discount: 0 });
  }
  const boothId = newId();
  const oneOff = (sku: string) => oneOffs.find((i) => i.sku === sku)!;
  for (const [sku, offset, hour] of FAIR.sold) baskets.push({ when: at(offset, hour), pieces: [[oneOff(sku), 1]], paidShare: 1, discount: 0, boothId });
  // Some customers still owe: one for a long time, the others lately.
  const big = baskets.filter((b) => b.customer && toMoney(b) > money(100_000)).sort((a, b) => a.when.getTime() - b.when.getTime());
  function toMoney(b: Basket) {
    return b.pieces.reduce((sum, [item, n]) => sum + item.sellingPrice * n, 0);
  }
  [0, big.length - 1, big.length - 2, big.length - 4].forEach((i, n) => big[i] && (big[i].paidShare = [0.6, 0.5, 0, 0.7][n]));

  const past = baskets.filter((b) => b.when <= now).sort((a, b) => a.when.getTime() - b.when.getTime());
  past.forEach((b, index) => {
    const id = newId();
    const invoiceNumber = `INV-${String(index + 1).padStart(4, "0")}`;
    const branchId = b.pieces[0][0].branchId;
    const staffId = sellerAt(branchId);
    const subtotal = round2(toMoney(b));
    const discount = round2(Math.floor(subtotal * b.discount));
    const total = round2(subtotal - discount);
    const amountPaid = round2(b.paidShare === 1 ? total : Math.floor(total * b.paidShare));
    const method = pick(total > money(60_000) ? (["BANK_TRANSFER", "CARD"] as const) : (["CASH", "CASH", "CARD", "MOBILE_MONEY"] as const));
    sales.push({ ...base, id, invoiceNumber, customerId: b.customer?.id ?? null, branchId, staffId, subtotal, discount, total, amountPaid, paymentStatus: amountPaid === total ? "PAID" : amountPaid > 0 ? "PARTIAL" : "UNPAID", paymentMethod: method, boothId: b.boothId ?? null, createdAt: b.when });
    if (amountPaid > 0) payments.push({ ...base, saleId: id, amount: amountPaid, method, recordedById: staffId, paidAt: b.when, createdAt: b.when });
    let cost = 0;
    for (const [item, quantity] of b.pieces) {
      saleItems.push({ ...base, saleId: id, inventoryItemId: item.id!, quantity, priceEach: item.sellingPrice });
      cost += item.costPrice * quantity;
      soldOf.set(item.id!, (soldOf.get(item.id!) ?? 0) + quantity);
      movements.push({ ...base, itemId: item.id!, type: "SOLD", occurredAt: b.when, createdAt: b.when, holderType: "CUSTOMER", holderName: b.customer?.name ?? "Walk-in customer", holderCustomerId: b.customer?.id ?? null, quantity, amount: round2(item.sellingPrice * quantity), sourceType: "SALE", sourceId: id, sourceRef: invoiceNumber, staffId });
    }
    ledger.push({ ...base, branchId, type: "INCOME", amount: total, description: `Sale ${invoiceNumber}`, saleId: id, date: b.when, createdAt: b.when });
    post(b.when, `Sale ${invoiceNumber}`, [[ACCOUNTS_USED.cash, amountPaid, 0], [ACCOUNTS_USED.receivable, total - amountPaid, 0], [ACCOUNTS_USED.sales, 0, total], [ACCOUNTS_USED.cost, cost, 0], [ACCOUNTS_USED.stock, 0, cost]], { saleId: id, reference: invoiceNumber, branchId, createdById: staffId });
  });
  for (const item of oneOffs) if (soldOf.has(item.id!)) Object.assign(item, { status: "SOLD", quantity: 0 });

  // ---- Suppliers and what was bought from them.
  const suppliers: Prisma.SupplierCreateManyInput[] = [
    { ...base, id: newId(), name: "Silverline Wholesale", contactName: "Anton Joseph", phone: `+1 202 555 0${phone++}`, email: "orders.silverline@example.com" },
    { ...base, id: newId(), name: "Ratnapura Stone Traders", contactName: "Sunil Abeysekara", phone: `+1 202 555 0${phone++}`, email: "sunil.stones@example.com" },
    { ...base, id: newId(), name: "Bright Box Packaging", contactName: "Mei Wong", phone: `+1 202 555 0${phone++}`, email: "hello.brightbox@example.com" },
  ];
  const expenses: Prisma.ExpenseCreateManyInput[] = [];
  const spend = (when: Date, category: string, description: string, amount: number, more: Partial<Prisma.ExpenseCreateManyInput> = {}, words = description) => {
    const id = newId();
    const branchId = more.branchId ?? mainBranchId;
    expenses.push({ ...base, id, branchId, category, description, amount, date: when, createdAt: when, createdById: accountant, ...more });
    ledger.push({ ...base, branchId, type: "EXPENSE", amount, description: words, expenseId: id, date: when, createdAt: when });
    post(when, words, [[EXPENSE_ACCOUNT[category], amount, 0], [ACCOUNTS_USED.cash, 0, amount]], { expenseId: id, branchId, createdById: accountant });
    return id;
  };
  const purchaseOrders: Prisma.PurchaseOrderCreateManyInput[] = [];
  const purchaseItems: Prisma.PurchaseOrderItemCreateManyInput[] = [];
  const bought = new Map<string, number>();
  let paidForStock = 0;
  const order = (n: number, supplier: number, offset: number, status: "RECEIVED" | "ORDERED", what: [line: number, quantity: number][], paidShare: number) => {
    const id = newId();
    const orderNumber = `PO-${String(n).padStart(4, "0")}`;
    const totalAmount = round2(what.reduce((sum, [i, q]) => sum + lines[i].costPrice * q, 0));
    const amountPaid = round2(paidShare === 1 ? totalAmount : Math.floor(totalAmount * paidShare));
    const when = at(openDay(offset), 11);
    purchaseOrders.push({ ...base, id, orderNumber, supplierId: suppliers[supplier].id!, branchId: mainBranchId, status, orderDate: when, createdAt: when, expectedDate: day(offset + 12), totalAmount, amountPaid, createdById: manager });
    for (const [i, quantity] of what) {
      purchaseItems.push({ ...base, purchaseOrderId: id, description: `${lines[i].name} (${lines[i].sku})`, quantity, unitCost: lines[i].costPrice });
      if (status === "RECEIVED") bought.set(lines[i].id!, (bought.get(lines[i].id!) ?? 0) + quantity);
    }
    if (amountPaid > 0) {
      const name = suppliers[supplier].name;
      spend(at(openDay(offset), 15), "Purchase order", `Payment for ${orderNumber} — ${name}`, amountPaid, { purchaseOrderId: id }, `${orderNumber}: payment to ${name}`);
      paidForStock += amountPaid;
    }
  };
  order(1, 0, -110, "RECEIVED", [[0, 20], [2, 12], [4, 15]], 1);
  order(2, 0, -58, "RECEIVED", [[1, 10], [5, 8], [6, 6]], 1);
  order(3, 1, -24, "RECEIVED", [[8, 10]], 0.4);
  order(4, 0, -4, "ORDERED", [[3, 20], [7, 20]], 0);

  // ---- Bills, clock-ins, leave and pay, month by month.
  const leave: Prisma.LeaveRequestCreateManyInput[] = [
    { ...base, id: newId(), staffId: kasun, type: "VACATION", startDate: day(-33), endDate: day(-32), reason: "Family visit", status: "APPROVED", reviewedById: manager, reviewedAt: at(-40, 12), createdAt: at(-41, 12) },
    { ...base, id: newId(), staffId: ishara, type: "PERSONAL", startDate: day(9), endDate: day(10), reason: "Wedding in the family", status: "PENDING", createdAt: at(-1, 12) },
  ];
  const clockIns: Prisma.AttendanceLogCreateManyInput[] = [];
  for (const s of staff) {
    for (let offset = start; offset <= 0; offset++) {
      const away = leave.some((l) => l.staffId === s.id && l.status === "APPROVED" && day(offset) >= l.startDate && day(offset) <= l.endDate);
      if (closed(offset) || away || (offset < 0 && chance() < 0.02)) continue;
      const clockInAt = at(offset, 8, between(48, 70));
      if (clockInAt > now) continue;
      const clockOutAt = at(offset, 18, between(0, 25));
      clockIns.push({ ...base, staffId: s.id!, branchId: s.branchId!, clockInAt, clockOutAt: clockOutAt <= now ? clockOutAt : null });
    }
  }
  const payroll: Prisma.PayrollRunCreateManyInput[] = [];
  for (let back = 5; back >= 0; back--) {
    const first = offsetOf(monthStart(back));
    for (const [category, description, dayOfMonth, amount] of MONTHLY_BILLS) {
      const when = at(first + dayOfMonth - 1, 10, 15);
      if (when > now) continue;
      const varies = category === "Rent" ? amount : amount * (0.85 + chance() * 0.3);
      spend(when, category, description, money(varies));
    }
    if (back === 0) continue; // this month isn't over: working it out is a good thing to show
    const periodStart = new Date(monthStart(back));
    const periodEnd = new Date(monthStart(back - 1) - 1); // the last moment of the month, as the payroll page has it
    const payDay = new Date(at(offsetOf(monthStart(back - 1)) - 1, 19).getTime());
    for (const s of staff) {
      const present = attendanceDays(clockIns.filter((c) => c.staffId === s.id).map((c) => c.clockInAt as Date), periodStart, periodEnd);
      const onLeave = leaveDays(leave.filter((l) => l.staffId === s.id && l.status === "APPROVED") as { startDate: Date; endDate: Date }[], periodStart, periodEnd);
      const plain = payrollFigures(s.baseSalary!, periodStart, periodEnd, present, onLeave, 0);
      const sundays = Array.from({ length: plain.totalDays }, (_, i) => new Date(periodStart.getTime() + i * DAY)).filter((d) => d.getUTCDay() === 0).length;
      const adjustment = round2((s.baseSalary! / plain.totalDays) * sundays);
      const { netPay } = payrollFigures(s.baseSalary!, periodStart, periodEnd, present, onLeave, adjustment);
      const dates = `${periodStart.toISOString().slice(0, 10)} to ${periodEnd.toISOString().slice(0, 10)}`;
      const expenseId = spend(payDay, "Payroll", `Payroll — ${s.name} (${dates})`, netPay, { branchId: s.branchId! });
      payroll.push({ ...base, staffId: s.id!, branchId: s.branchId!, periodStart, periodEnd, baseSalary: s.baseSalary!, daysPresent: present, leaveDaysTaken: onLeave, adjustment, adjustmentNote: "Weekly days off are paid", netPay, status: "PAID", paidAt: payDay, expenseId, createdById: accountant, createdAt: payDay });
    }
  }

  // ---- What was in the shop, and in the bank, on the first day.
  let openingStock = 0;
  for (const item of items) {
    const atStart = item.quantity! + (soldOf.get(item.id!) ?? 0) - (bought.get(item.id!) ?? 0);
    openingStock += item.costPrice * (atStart + (bought.get(item.id!) ?? 0));
    movements.push({ ...base, itemId: item.id!, type: "CREATED", occurredAt: item.createdAt as Date, createdAt: item.createdAt as Date, holderType: "SHOP", holderBranchId: item.branchId, quantity: atStart, staffId: manager });
  }
  openingStock = round2(openingStock - paidForStock); // stock bought later comes in as it is paid for
  const openingCash = money(1_600_000);
  post(at(start, 8), "Money and stock at the start", [[ACCOUNTS_USED.cash, openingCash, 0], [ACCOUNTS_USED.stock, openingStock, 0], [ACCOUNTS_USED.capital, 0, openingCash + openingStock]], {});
  entries.sort((a, b) => (a.date as Date).getTime() - (b.date as Date).getTime()).forEach((e, i) => (e.entryNumber = `JE-${String(i + 1).padStart(6, "0")}`));

  // ---- Goods out of the shop: on approval, and at the fair. They are still ours, so the books don't change.
  const bySku = new Map(items.map((i) => [i.sku, i]));
  const brokers: Prisma.BrokerCreateManyInput[] = [
    { ...base, id: newId(), name: "Imran Saleem", company: "Harbour Gem Traders", phone: `+1 202 555 0${phone++}`, email: "imran.harbour@example.com", branchId: mainBranchId, createdById: ownerId, createdAt: at(start, 10) },
    { ...base, id: newId(), name: "Elena Petrova", company: "Petrova Fine Jewels", phone: `+1 202 555 0${phone++}`, email: "elena.petrova@example.com", branchId: mainBranchId, createdById: ownerId, createdAt: at(start, 10) },
  ];
  const memos: Prisma.BrokerMemoCreateManyInput[] = [];
  const memoItems: Prisma.BrokerMemoItemCreateManyInput[] = [];
  ON_APPROVAL.forEach((m, i) => {
    const id = newId();
    const memoNumber = `MEMO-${String(i + 1).padStart(4, "0")}`;
    const issuedAt = at(openDay(m.out), 12);
    const [broker, buyer] = [m.broker === undefined ? null : brokers[m.broker], m.customer === undefined ? null : customers[m.customer]];
    const back = m.lines.some(([, , returned]) => returned > 0);
    memos.push({ ...base, id, memoNumber, brokerId: broker?.id ?? null, customerId: buyer?.id ?? null, branchId: mainBranchId, status: back ? "PARTIALLY_RETURNED" : "OPEN", issuedAt, expectedReturnAt: day(m.due), createdById: ownerId, createdAt: issuedAt, updatedAt: issuedAt });
    for (const [sku, quantity, returned] of m.lines) {
      const item = bySku.get(sku)!;
      memoItems.push({ ...base, memoId: id, inventoryItemId: item.id!, quantity, returnedQuantity: returned, valueEach: item.sellingPrice });
      item.quantity = item.quantity! - quantity + returned;
      if (item.quantity === 0) item.status = "CONSIGNMENT";
      const source = { itemId: item.id!, sourceType: "BROKER_MEMO", sourceId: id, sourceRef: memoNumber, staffId: ownerId };
      const backAt = new Date(issuedAt.getTime() + 3 * DAY);
      movements.push({ ...base, ...source, type: "MEMO_OUT", occurredAt: issuedAt, createdAt: issuedAt, quantity, amount: round2(item.sellingPrice * quantity), ...(buyer ? { holderType: "BUYER", holderName: buyer.name, holderCustomerId: buyer.id } : { holderType: "BROKER", holderName: broker!.name, holderBrokerId: broker!.id }) });
      if (returned > 0) movements.push({ ...base, ...source, type: "MEMO_RETURNED", occurredAt: backAt, createdAt: backAt, quantity: returned, holderType: "SHOP", holderBranchId: mainBranchId });
    }
  });

  const packed = at(-3, 17);
  const booths: Prisma.BoothCreateManyInput[] = [{ ...base, id: boothId, branchId: mainBranchId, name: FAIR.name, place: FAIR.place, currency, startsOn: day(-2), endsOn: day(2), createdById: manager, createdAt: packed }];
  const boothStones: Prisma.BoothStoneCreateManyInput[] = [];
  for (const sku of [...FAIR.there, ...FAIR.sold.map(([s]) => s)]) {
    const item = bySku.get(sku)!;
    const there = FAIR.there.includes(sku);
    boothStones.push({ ...base, boothId, inventoryItemId: item.id!, quantity: 1, status: there ? "OUT" : "SOLD", takenAt: packed });
    movements.push({ ...base, itemId: item.id!, type: "SENT_TO_BOOTH", occurredAt: packed, createdAt: packed, holderType: "BOOTH", holderName: FAIR.name, holderBranchId: mainBranchId, quantity: 1, sourceType: "BOOTH", sourceId: boothId, sourceRef: FAIR.name, staffId: manager });
    if (there) item.status = "AT_BOOTH";
  }

  // ---- Orders, repairs and messages that are open now.
  const orders: Prisma.OrderCreateManyInput[] = [];
  const history: Prisma.OrderStatusHistoryCreateManyInput[] = [];
  const job = (n: number, who: number, orderType: string, productOrService: string, value: number, from: number, due: number, status: Prisma.OrderCreateManyInput["status"], progressPercent: number, more: Partial<Prisma.OrderCreateManyInput> = {}) => {
    const id = newId();
    const orderDate = at(openDay(from), 12);
    const deadline = at(due, 17);
    const done = status === "COMPLETED" ? at(openDay(due), 15) : null;
    orders.push({ ...base, id, orderNumber: `ORD-${String(n).padStart(4, "0")}`, customerId: customers[who].id, customerContact: customers[who].phone, orderType, productOrService, orderValue: money(value), orderDate, createdAt: orderDate, originalDeadline: deadline, currentDeadline: deadline, status, progressPercent, branchId: mainBranchId, primaryStaffId: craftsman, createdById: kasun, completedAt: done, ...more });
    history.push({ ...base, orderId: id, toStatus: "NEW_ORDER", changedById: kasun, createdAt: orderDate });
    if (status !== "NEW_ORDER") history.push({ ...base, orderId: id, fromStatus: "NEW_ORDER", toStatus: status!, changedById: craftsman, createdAt: done ?? new Date(Math.min(orderDate.getTime() + 2 * DAY, now.getTime())) });
  };
  job(1, 0, "Custom jewellery", "Bridal necklace and earring set", 385_000, -52, -20, "COMPLETED", 100);
  job(2, 5, "Engraving", "Name engraved inside two rings", 9_500, -30, -23, "COMPLETED", 100, { quantity: 2 });
  job(3, 2, "Custom jewellery", "Sapphire engagement ring, size 12", 265_000, -19, -2, "IN_PRODUCTION", 70, { customizationRequirements: "Four claws, thin band" });
  job(4, 8, "Custom jewellery", "Pendant from the customer's own stone", 74_000, -14, 0, "QUALITY_CHECK", 90);
  job(5, 3, "Name necklace", "Name necklace: Zara", 18_500, -6, 0, "READY_FOR_DELIVERY", 100);
  job(6, 10, "Custom jewellery", "Matching wedding bands", 212_000, -9, 1, "IN_PRODUCTION", 60, { quantity: 2 });
  job(7, 12, "Resizing", "Ruby ring made two sizes smaller", 12_000, -3, 5, "ASSIGNED", 20);
  job(8, 14, "Custom jewellery", "Moonstone bracelet for a gift", 46_000, -2, 12, "WAITING_FOR_MATERIALS", 10);
  job(9, 15, "Custom jewellery", "Family crest signet ring", 128_000, -1, 21, "NEW_ORDER", 0);

  const repair = (who: number, description: string, from: number, promised: number, status: Prisma.RepairOrderCreateManyInput["status"], cost: number): Prisma.RepairOrderCreateManyInput => ({
    ...base,
    customerId: customers[who].id!,
    branchId: mainBranchId,
    description,
    intakeDate: at(openDay(from), 13),
    createdAt: at(openDay(from), 13),
    promisedDate: day(promised),
    status,
    estimatedCost: money(cost),
    finalCost: status === "COMPLETED" ? money(cost) : null,
    completedAt: status === "COMPLETED" ? at(openDay(promised), 16) : null,
    assignedToId: craftsman,
    assignedSalesId: kasun,
    createdById: kasun,
  });
  const repairs = [
    repair(1, "Clasp broken on a gold chain", -34, -27, "COMPLETED", 6_500),
    repair(4, "Stone loose in a cluster ring", -21, -12, "COMPLETED", 8_000),
    repair(6, "Two claws worn, retip", -8, -1, "IN_PROGRESS", 11_500),
    repair(9, "Polish and rhodium plating", -5, 1, "READY", 7_500),
    repair(13, "Bracelet safety chain missing", -2, 6, "RECEIVED", 5_500),
  ];

  const messages: Prisma.WhatsAppInboundOrderCreateManyInput[] = [
    { who: 0, text: "Hi! Can I order 2 Pearl Drop Earrings please? I sent the money by bank transfer. I will collect on Saturday.", item: "Pearl Drop Earrings", quantity: 2, price: 12_000, paid: true, hours: 1 },
    { who: 13, text: "Hello, do you still have the Birthstone Pendant? I want one for my sister, please keep it for me.", item: "Birthstone Pendant", quantity: 1, price: 16_000, paid: false, hours: 3 },
  ].map((m) => {
    const c = customers[m.who];
    const price = money(m.price);
    return {
      ...base,
      fromPhone: c.phone!.replace(/\D/g, ""),
      waMessageId: `practice-${newId()}`,
      messageType: "text",
      rawText: m.text,
      customerNameGuess: c.name,
      receivedAt: new Date(now.getTime() - m.hours * 3_600_000),
      extractedJson: { customerName: c.name, customerPhone: c.phone, orderNumber: null, items: [{ description: m.item, quantity: m.quantity, priceEach: price }], discount: null, amountPaid: m.paid ? price * m.quantity : null, paymentMethod: m.paid ? "BANK_TRANSFER" : null, dueDate: null, handledBy: null, notes: null },
    };
  });

  const notes: Prisma.CustomerNoteCreateManyInput[] = [
    { ...base, customerId: customers[0].id!, staffId: kasun, body: "Likes white gold. Ring size 12.", createdAt: at(-9, 15) },
    { ...base, customerId: customers[4].id!, staffId: manager, body: "Hasn't been in for a while. Call about the new sapphire rings.", followUpAt: day(1), createdAt: at(-3, 15) },
    { ...base, customerId: customers[18].id!, staffId: kasun, body: "Asked about an engagement ring. Send photos.", followUpAt: day(2), createdAt: at(-5, 15) },
  ];

  // ---- The week.
  const monday = -((day(0).getUTCDay() + 6) % 7);
  const roster: Prisma.RosterShiftCreateManyInput[] = [];
  for (let offset = monday - 7; offset < monday + 14; offset++) {
    if (closed(offset)) continue;
    staff.forEach((s, i) => {
      if ((offset - monday + 21) % 7 === i % 5 && i !== 0) return; // one day off in the week, besides Sunday
      const late = (i + offset - monday + 21) % 2 === 1 && s.role === "SALES";
      roster.push({ ...base, staffId: s.id!, branchId: s.branchId!, date: day(offset), startTime: late ? "11:00" : "09:00", endTime: late ? "20:00" : "18:00", isWeekend: day(offset).getUTCDay() === 6, createdById: manager });
    });
  }
  // ---- Name necklaces: four on the list, two already printed.
  const necklaces: Prisma.NecklaceNameCreateManyInput[] = ([
    ["Priya", 2, 40, "18K yellow gold", null],
    ["Sahan", 5, 45, "Silver, for the front desk", null],
    ["Farah", null, 40, "Picture sent, waiting", null],
    ["Amaya", null, 40, "", null],
    ["Zara", 7, 42, "Silver, gold plated", -3],
    ["Nimal", 1, 38, "Silver", -8],
  ] as const).map(([name, design, widthMm, note, printed], i) => ({ ...base, orderId: name === "Zara" ? orders[4].id : null, name, design, widthMm, note, listedAt: at((printed ?? -1) - 1, 15, i), printedAt: printed === null ? null : at(printed, 16) }));

  const year = day(0).getUTCFullYear();
  const entitlements: Prisma.LeaveEntitlementCreateManyInput[] = staff.flatMap((s) => (["VACATION", "SICK"] as const).map((type) => ({ ...base, staffId: s.id!, type, year, daysAllotted: type === "VACATION" ? 14 : 7 })));

  const tasks: Prisma.TaskCreateManyInput[] = [
    { ...base, title: "Count the silver display", status: "PENDING", dueDate: at(0, 18), assignedToId: kasun, assignedById: manager, branchId: mainBranchId, createdAt: at(-1, 9) },
    { ...base, title: "Photograph the new rings", status: "IN_PROGRESS", priority: "HIGH", dueDate: at(1, 18), assignedToId: ishara, assignedById: manager, branchId: secondBranchId, createdAt: at(-2, 9) },
    { ...base, title: "Send last month's reports to the accountant", status: "DONE", dueDate: at(-3, 18), completedAt: at(-3, 16), assignedToId: accountant, assignedById: ownerId, branchId: mainBranchId, createdAt: at(-6, 9) },
  ];
  const budgets: Prisma.BudgetCreateManyInput[] = ([["Marketing", 30_000], ["Packaging", 10_000], ["Utilities", 20_000]] as const).map(([category, limit]) => ({ ...base, branchId: mainBranchId, category, monthlyLimit: money(limit) }));
  const targets: Prisma.SalesTargetCreateManyInput[] = [kasun, ishara].map((staffId, i) => ({ ...base, staffId, branchId: i ? secondBranchId : mainBranchId, periodStart: new Date(monthStart(0)), periodEnd: new Date(monthStart(-1) - DAY), targetAmount: money(i ? 800_000 : 2_200_000) }));

  // The cash drawer: closed on the last open day before today, a little short.
  const lastOpen = openDay(-1);
  const opened = at(lastOpen, 9);
  const closedAt = at(lastOpen, 18, 30);
  const mainSales = new Set(sales.filter((s) => s.branchId === mainBranchId).map((s) => s.id));
  const cashIn = payments.filter((p) => p.method === "CASH" && mainSales.has(p.saleId) && (p.paidAt as Date) >= opened && (p.paidAt as Date) <= closedAt).reduce((sum, p) => sum + p.amount, 0);
  const openingFloat = money(20_000);
  const expectedCash = round2(openingFloat + cashIn);
  const short = money(200);
  const drawers: Prisma.CashDrawerSessionCreateManyInput[] = [{ ...base, branchId: mainBranchId, openedById: kasun, openedAt: opened, openingFloat, closedById: manager, closedAt, expectedCash, countedCash: round2(expectedCash - short), variance: -short, notes: "Counted twice" }];

  return { branches, staff, customers, suppliers, items, sales, saleItems, payments, expenses, ledger, entries, movements, purchaseOrders, purchaseItems, leave, entitlements, clockIns, payroll, roster, necklaces, brokers, memos, memoItems, booths, boothStones, orders, history, repairs, messages, notes, tasks, budgets, targets, drawers };
}

export type PracticeData = ReturnType<typeof practiceData>;
