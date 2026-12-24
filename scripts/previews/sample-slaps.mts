// Fills an empty SLAPS database (after its own seed) with a made-up association. Copy to its prisma folder and run with tsx. See README.md.
import { PrismaClient } from "@prisma/client";
const db = new PrismaClient();
const day = (n: number) => new Date(Date.now() + n * 86400000);
let s = 7; const r = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
async function main() {
  const org = await db.organization.findFirstOrThrow(); const organizationId = org.id;
  const admin = await db.user.findFirstOrThrow(); await db.user.update({ where: { id: admin.id }, data: { name: "Sample Admin", role: "ADMIN" } });
  const tiers = await db.membershipTierDefinition.findMany({ where: { organizationId }, orderBy: { rank: "asc" } });
  const roles = await db.roleDefinition.findMany({ where: { organizationId }, orderBy: { rank: "asc" } });
  const acc = Object.fromEntries((await db.account.findMany()).map((a) => [a.code, a.id]));
  const names = ["Anoma Perera","Dilrukshi Fernando","Shalini Nadarajah","Fathima Rizwan","Kumari Jayasinghe","Nirosha Silva","Tharanga Gunawardena","Priya Selvam","Chandima Weerasinghe","Ruwani de Mel","Samantha Bandara","Hiruni Wickramage","Zainab Cader","Malathi Rajan","Iresha Dias","Sewwandi Herath","Yasmin Hameed","Geethika Alwis","Nadeeka Ratnayake","Sanduni Peiris","Lakmini Senanayake","Vasuki Kumaran","Oshadi Mendis","Renuka Abeysekara"];
  const jobs = ["Executive Secretary, bank","Personal Assistant to the CEO","Office Manager, hotel group","Board Secretary","Administrator, university","Senior Secretary, shipping company"];
  const members = [];
  for (const [i, name] of names.entries()) members.push(await db.member.create({ data: { name, email: `${name.toLowerCase().replace(/ /g, ".")}@example.com`, phone: `+94 11 555 01${String(i).padStart(2, "0")}`, jobTitle: pick(jobs), tierId: tiers[i % 6 === 5 ? tiers.length - 1 : i % 3 === 0 ? 1 % tiers.length : 0].id, status: i > 21 ? "PENDING" : i > 19 ? "LAPSED" : "ACTIVE", joinedAt: day(-200 - i * 90), organizationId } }));
  const terms = [];
  for (const [i, agm] of [31, 32, 33].entries()) terms.push(await db.committeeTerm.create({ data: { agmNumber: agm, startDate: day(-365 * (2 - i) - 150), endDate: i < 2 ? day(-365 * (1 - i) - 151) : null, organizationId } }));
  for (const [t, term] of terms.entries()) for (const [i, role] of roles.entries()) await db.committeeRole.create({ data: { termId: term.id, memberId: members[(i + t * 4) % 18].id, roleDefinitionId: role.id, organizationId } });
  for (const [i, [name, description]] of ([["Training and Workshops", "Plans the monthly skills workshops"], ["Welfare", "Looks after members in need"], ["Newsletter", "Writes and sends the quarterly newsletter"], ["Congress Delegation", "Prepares for the next regional congress"]] as const).entries()) await db.group.create({ data: { name, description, organizationId, members: { connect: members.slice(i * 4, i * 4 + 6).map((m) => ({ id: m.id })) } } });
  const events = [];
  for (const [name, n, venue, status] of [["Members' Day", 24, "Sample Hall, Colombo", "CONFIRMED"], ["Annual General Meeting", 75, "Sample Hotel, Colombo", "PLANNED"], ["School Books Donation", -40, "Sample School, Matara", "COMPLETED"], ["Workshop: Minutes that Work", 10, "Sample Training Centre", "CONFIRMED"]] as const) events.push(await db.event.create({ data: { name, eventDate: day(n), venue, status, description: "Sample event", organizationId } }));
  const projects = [];
  for (const [name, ev, status] of [["Members' Day programme", 0, "ACTIVE"], ["AGM booklet", 1, "PLANNING"], ["New member welcome pack", null, "ACTIVE"], ["School Books Donation", 2, "COMPLETED"]] as const) projects.push(await db.project.create({ data: { name, status, startDate: day(-30), endDate: day(40), eventId: ev === null ? null : events[ev].id, description: "Sample project", organizationId } }));
  for (const [i, [title, p, status, due]] of ([["Book the hall", 0, "DONE", -10], ["Confirm the guest speaker", 0, "IN_PROGRESS", 6], ["Send the invitations", 0, "TODO", 9], ["Arrange lunch for 80", 0, "TODO", -2], ["Collect the reports", 1, "TODO", 30], ["Choose the cover design", 1, "IN_PROGRESS", 18], ["Write the welcome letter", 2, "IN_PROGRESS", 4], ["Order name badges", 2, "TODO", 12], ["Buy the books", 3, "DONE", -50], ["Thank the donors", 3, "DONE", -35]] as const).entries()) await db.task.create({ data: { title, status, priority: i % 4 === 1 ? "HIGH" : "NORMAL", dueDate: day(due), projectId: projects[p].id, assigneeId: members[i].id, organizationId } });
  const entry = (date: Date, description: string, voucherType: any, lines: [string, number][], more: object = {}) => db.journalEntry.create({ data: { date, description, voucherType, organizationId, ...more, postings: { create: lines.map(([code, amount], i) => ({ accountId: acc[code], amount, organizationId, clearedAt: i === 0 && date < day(-30) ? date : null })) } } });
  await entry(day(-220), "Opening balances", "OPENING_BALANCE", [["Assets:Bank:Checking", 485000], ["Assets:Cash", 25000], ["Equity:OpeningBalances", -510000]]);
  for (const [i, m] of members.slice(0, 22).entries()) {
    const start = day(-(20 + i * 13)), amount = 5000;
    await db.membershipSubscription.create({ data: { memberId: m.id, annualAmount: amount, currentPeriodStart: start, currentPeriodEnd: new Date(+start + 365 * 86400000), status: i > 19 ? "LAPSED" : "ACTIVE", organizationId } });
    await entry(start, `Membership dues, ${m.name}`, "DUES_INVOICE", [["Assets:Receivable:Members", amount], ["Income:Dues", -amount]], { memberId: m.id });
    if (i % 5 !== 3) await entry(new Date(+start + 9 * 86400000), `Dues received, ${m.name}`, "DUES_PAYMENT", [["Assets:Bank:Checking", amount], ["Assets:Receivable:Members", -amount]], { memberId: m.id });
  }
  await entry(day(-45), "Sponsorship for the books donation", "ADJUSTMENT", [["Assets:Bank:Checking", 120000], ["Income:Donations", -120000]], { eventId: events[2].id });
  await entry(day(-41), "Books and stationery", "EXPENSE", [["Expenses:CSR", 98500], ["Assets:Bank:Checking", -98500]], { eventId: events[2].id });
  await entry(day(-12), "Deposit for the hall", "EXPENSE", [["Expenses:Events:AGM", 40000], ["Assets:Bank:Checking", -40000]], { eventId: events[0].id });
  await entry(day(-8), "Printing and postage", "EXPENSE", [["Expenses:Admin", 7350], ["Assets:Cash", -7350]]);
  await entry(day(-5), "Bank charges", "EXPENSE", [["Expenses:BankCharges", 450], ["Assets:Bank:Checking", -450]]);
  const y = new Date().getFullYear();
  for (const [code, amount] of [["Income:Dues", 120000], ["Income:Donations", 150000], ["Expenses:Events:AGM", 180000], ["Expenses:CSR", 100000], ["Expenses:Admin", 45000]] as const) await db.budget.create({ data: { accountId: acc[code], fiscalYear: y, amount, organizationId } });
  const treasurer = await db.user.create({ data: { email: "treasurer@example.com", name: "Sample Treasurer", role: "TREASURER", passwordHash: "x", organizationId } });
  for (const [d, a, st, n] of [["Taxi to the venue visit", 1850, "PENDING", -3], ["Refreshments for the committee", 4200, "APPROVED", -9], ["Envelopes", 960, "REJECTED", -20]] as const) await db.expenseClaim.create({ data: { submittedById: treasurer.id, accountId: acc["Expenses:Admin"], amount: a, description: d, expenseDate: day(n), status: st, reviewedById: st === "PENDING" ? null : admin.id, organizationId } });
  const branch = await db.branch.create({ data: { name: "Colombo office", address: "Sample Road, Colombo", latitude: 6.9271, longitude: 79.8612, organizationId } });
  for (const [title, n] of [["Committee meeting", -14], ["Workshop planning", -5], ["Committee meeting", 7]] as const) { const m = await db.meeting.create({ data: { title, startsAt: day(n), branchId: branch.id, organizationId } }); if (n < 0) for (const x of members.slice(0, 9 + n % 4)) await db.attendanceCheckIn.create({ data: { meetingId: m.id, memberId: x.id, checkedInAt: day(n), latitude: 6.9271, longitude: 79.8612, distanceMeters: Math.round(r() * 60), organizationId } }); }
}
main().then(() => console.log("sample data in")).catch((e) => { console.error(e); process.exit(1); }).finally(() => db.$disconnect());
