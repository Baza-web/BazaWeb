// The screens each preview shows. Sign-in details are for a copy with sample data on this computer.
const password = process.env.PREVIEW_PASSWORD;
const LAB = "http://localhost:3180", LAB_SITE = "http://localhost:3181", SLAPS = "http://localhost:3190", DINE = "http://localhost:5180";

const DINE_SCREENS = [["dashboard", "Dashboard"], ["pos", "New order (the till)"], ["orders", "Orders"], ["kitchen", "Kitchen"], ["tables", "Tables and bookings"], ["cash", "Cash drawer"], ["menu", "Menu"], ["inventory", "Stock"], ["purchasing", "Purchasing"], ["finance", "Finance"], ["team", "Team"], ["organisation", "Organisation"], ["activity", "Activity"]];
const ONE_OUTLET = ["pos", "tables"]; // these ask which outlet first
const dineIn = (group, email) => async (page) => {
  await page.goto(DINE);
  await page.getByLabel("Restaurant group").fill(group);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.locator("aside.sidebar").waitFor();
};

module.exports = {
  dineflow: {
    name: "DineFlow",
    about: "Orders, kitchen, tables, hotel rooms, stock and accounts for restaurants, street food stalls and hotels.",
    base: DINE,
    // A front page with a picture of every screen, in the system's own look (cover.cjs). To draw only this page again: node scripts/previews/cover.cjs <system>
    cover: {
      // The sign is the same as apps/web/src/ui/mark.tsx in DineFlow.
      mark: '<svg viewBox="0 0 48 48" aria-hidden="true" style="width:46px;height:46px;margin-right:12px;vertical-align:-11px"><circle cx="24" cy="7.5" r="3" fill="#eab868" /><path d="M5 33C5 21 13.5 11.5 24 11.5S43 21 43 33Z" fill="#c9801f" /><path d="M24 11.5 15.5 21 8 21.5C11 15.5 17 11.5 24 11.5Z" fill="#f3d49e" /><path d="M24 11.5 15.5 21h17Z" fill="#eab868" /><path d="M24 11.5 32.5 21l7.5.5C37 15.5 31 11.5 24 11.5Z" fill="#dd9a3c" /><path d="M8 21.5C6 25 5 29 5 33h6l4.5-12Z" fill="#dd9a3c" /><path d="M15.5 21 24 33H11Z" fill="#c9801f" /><path d="M15.5 21h17L24 33Z" fill="#dd9a3c" /><path d="M32.5 21 37 33H24Z" fill="#a66316" /><path d="M32.5 21l7.5.5C42 25 43 29 43 33h-6Z" fill="#824a15" /><path d="M3 37.5h42" stroke="#eab868" stroke-width="3.2" stroke-linecap="round" /><path d="M15 42.5h18" stroke="#a66316" stroke-width="2.4" stroke-linecap="round" /></svg>DINE<b>FLOW</b>',
      title: "Walk through DineFlow",
      start: [["A restaurant group", "restaurant-dashboard"], ["A hotel", "hotel-rooms"], ["A guest’s phone", "guest-order"]],
      wide: "restaurant-dashboard", phone: "guest-order",
    },
    say: [["localhost:5180", "your own address"]], // the page of codes names the address it was opened at
    css: ".chart{overflow-x:auto}", // charts are drawn for the width of a computer
    above: 80, // clear of the bar of buttons at the bottom on a phone
    also: [[/^\/$/, "sign-in"], [/#\/inventory\/stock\?/, "restaurant-inventory"]],
    follow: /#\/(?!orders\/(?!open|all))[a-z]+\/[a-z-]+$/,
    signIn: { group: dineIn("Urban Table", "owner@urbantable.example"), hotel: dineIn("Lagoon Bay Hotel", "owner@lagoonbay.example") },
    screens: [
      { group: "Website", slug: "restaurants", label: "For restaurants", url: "/restaurants" },
      { group: "Website", slug: "hotels", label: "For hotels", url: "/hotels" },
      { group: "Website", slug: "sign-in", label: "Sign in", url: "/", enter: "restaurant-dashboard" },
      { group: "Website", slug: "guest-order", label: "What a guest sees after scanning a table", url: `/order#${process.env.PREVIEW_GUEST_CODE}` },
      ...[...DINE_SCREENS, ["franchise", "Franchise"]].map(([id, label]) => ({ group: "A restaurant group", as: "group", slug: `restaurant-${id}`, label, url: `/#/${id}`, ready: "main h1", press: ONE_OUTLET.includes(id) && ["Colombo"] })),
      ...[["rooms", "Rooms"], ...DINE_SCREENS].map(([id, label]) => ({ group: "A hotel", as: "hotel", slug: `hotel-${id}`, label, url: `/#/${id}`, ready: "main h1", press: ONE_OUTLET.includes(id) && ["Rooftop Grill"] })),
    ],
  },
  slaps: {
    name: "SLAPS",
    about: "Members, committee, events, attendance, dues and accounts for an association.",
    base: SLAPS,
    cover: {
      mark: "SL<b>APS</b>",
      title: "Walk through SLAPS",
      start: [["The office", "dashboard"], ["Members", "members"], ["Accounts", "accounts"]],
      wide: "dashboard", phone: "members",
    },
    // Its texts name the real association it was made for.
    say: [["SLAAPS membership &amp; committee system", "Membership and committee system"], ["committee management for SLAAPS", "committee management"], ["SLAAPS", "the association"]],
    follow: /^(?!.*(export|\/qr\/|logout|\?)).*$/,
    signIn: { admin: async (page) => {
      await page.goto(`${SLAPS}/login`);
      await page.locator("input[type=email]").fill("admin@example.com");
      await page.locator("input[type=password]").fill(password);
      await page.locator("form button").last().click();
      await page.waitForURL("**/dashboard");
    } },
    screens: [
      { group: "Sign in", slug: "sign-in", label: "Office sign-in", url: "/login", enter: "dashboard" },
      { group: "Sign in", slug: "member-sign-in", label: "Member sign-in", url: "/member-login" },
      ...[["dashboard", "Dashboard", "/dashboard"], ["team", "Our team", "/team"], ["team-history", "Past teams", "/team/history"], ["presidency", "Presidency", "/presidency"], ["members", "Members", "/members"], ["new-member", "Add a member", "/members/new"], ["groups", "Groups", "/groups"], ["projects", "Projects and tasks", "/projects"], ["tasks", "All tasks", "/tasks"], ["events", "Events", "/events"], ["attendance", "Attendance", "/attendance"], ["branches", "Meeting places", "/attendance/branches"]].map(([slug, label, url]) => ({ group: "People and events", as: "admin", slug, label, url })),
      ...[["dues", "Dues", "/dues"], ["accounts", "Accounts", "/accounts"], ["entries", "Entries", "/accounts/entries"], ["income-statement", "Income statement", "/accounts/income-statement"], ["balance-sheet", "Balance sheet", "/accounts/balance-sheet"], ["budget", "Budget", "/accounts/budget"], ["expenses", "Expenses", "/expenses"]].map(([slug, label, url]) => ({ group: "Money", as: "admin", slug, label, url })),
      ...[["federation", "Federation", "/federation"], ["hierarchy", "Roles and membership types", "/hierarchy"], ["users", "Staff accounts", "/users"], ["account", "My account", "/account"]].map(([slug, label, url]) => ({ group: "Settings", as: "admin", slug, label, url })),
    ],
  },
  "gemlab-os": {
    name: "GemLab OS",
    about: "Samples, stones, certificates and QR codes for a gem testing laboratory.",
    cover: {
      mark: "GEMLAB <b>OS</b>",
      title: "Walk through GemLab OS",
      start: [["The laboratory", "dashboard"], ["Certificates", "certificates"], ["What a buyer sees", "verified"]],
      wide: "dashboard", phone: "verified", night: "#0b1020",
    },
    base: LAB,
    also: [[/^\/verify$/, "verify"], [/^\/verify\/qr\//, "verified"]],
    // Nothing here may pass for a real certificate.
    say: [[/GRL-(?=([SGJ]-)?\d{4}-)/g, "SAMPLE-"], [/This result was just re-checked[^<]*always verify live at/g, "This is a made-up certificate, shown as an example. A real certificate is always checked live at"], [/verify-badge-valid">Valid</g, 'verify-badge-valid">Example of a valid certificate<']],
    follow: /\/dashboard\/(qr-management|certificates\/preview)\/c/,
    signIn: { lab: async (page) => {
      await page.goto(`${LAB}/login`, { waitUntil: "networkidle" });
      await page.locator("input").nth(0).fill("sample-gem-laboratory");
      await page.locator("input[type=email]").fill("owner@example.com");
      await page.locator("input[type=password]").fill(password);
      await page.locator("form button").last().click();
      await page.waitForURL("**/dashboard");
    } },
    screens: [
      { group: "Website", slug: "home", label: "Home", url: `${LAB_SITE}/` },
      { group: "Website", slug: "pricing", label: "Prices", url: `${LAB_SITE}/pricing` },
      { group: "Website", slug: "demo", label: "Book a demo", url: `${LAB_SITE}/demo` },
      { group: "Website", slug: "verify", label: "Check a certificate", url: `${LAB_SITE}/verify` },
      { group: "Website", slug: "verified", label: "What a buyer sees after scanning", url: `${LAB_SITE}/verify/qr/${process.env.PREVIEW_QR}` },
      { group: "Website", slug: "sign-in", label: "Sign in", url: "/login", enter: "dashboard" },
      ...[["dashboard", "Dashboard", ""], ["samples", "Samples", "/samples"], ["gemstones", "Gemstones", "/gemstones"], ["jewellery", "Jewellery", "/jewellery"], ["customers", "Customers", "/customers"], ["certificates", "Certificates", "/certificates"], ["certificate", "One certificate, before it is issued", `/certificates/preview/${process.env.PREVIEW_DRAFT}`], ["issued", "Issued certificates", "/certificates/issued"], ["find", "Find and reprint", "/certificates/find"], ["qr-codes", "QR codes", "/qr-management"], ["partner-requests", "Requests from shops", "/partner-requests"], ["partner-access", "Shops that are connected", "/partner-access"], ["backups", "Backups", "/backups"], ["settings", "Settings", "/settings"]].map(([slug, label, path]) => ({ group: "The laboratory", as: "lab", slug, label, url: `/dashboard${path}` })),
    ],
  },
};
