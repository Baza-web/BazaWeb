import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { planAllowsFeature, type PlanFeature } from "../src/lib/planFeatures";
import type { Plan } from "@prisma/client";

const features: PlanFeature[] = ["reports","purchasing","repairs","creative","qr","travel","orders","whatsapp"];
const lower: Plan[] = ["FREE", "STARTER"];
test("commercial feature matrix and privileged lifetime exception", () => {
  for (const feature of features) {
    for (const plan of lower) assert.equal(planAllowsFeature({ plan, grantedFree: false }, feature), false, feature + "/" + plan);
    assert.equal(planAllowsFeature({ plan: "BASIC", grantedFree: false }, feature), ["reports", "purchasing", "repairs"].includes(feature), feature + "/BASIC");
    assert.equal(planAllowsFeature({ plan: "PRO", grantedFree: false }, feature), true, feature + "/PRO");
    for (const plan of ["FREE", "STARTER", "BASIC", "PRO"] as Plan[]) assert.equal(planAllowsFeature({ plan, grantedFree: true }, feature), true, feature + "/" + plan + "/comped");
  }
});

const actions = [
  [
    "src/app/(app)/purchasing/actions.ts",
    "purchasing"
  ],
  [
    "src/app/(app)/repairs/actions.ts",
    "repairs"
  ],
  [
    "src/app/(app)/creative/actions.ts",
    "creative"
  ],
  [
    "src/app/(app)/creative/channels/actions.ts",
    "creative"
  ],
  [
    "src/app/(app)/creative/voice-studio/actions.ts",
    "creative"
  ],
  [
    "src/app/(app)/creative/blog/actions.ts",
    "creative"
  ],
  [
    "src/app/(app)/creative/brand-voice/actions.ts",
    "creative"
  ],
  [
    "src/app/(app)/creative/channels/connect-meta/actions.ts",
    "creative"
  ],
  [
    "src/app/(app)/creative/channels/connect-google-business/actions.ts",
    "creative"
  ],
  [
    "src/app/(app)/qr/actions.ts",
    "qr"
  ],
  [
    "src/app/(app)/travel/actions.ts",
    "travel"
  ],
  [
    "src/app/(app)/orders/actions.ts",
    "orders"
  ],
  [
    "src/app/(app)/orders/production-actions.ts",
    "orders"
  ],
  [
    "src/app/(app)/whatsapp-orders/actions.ts",
    "whatsapp"
  ]
] as const;
const routes = [
  [
    "src/app/api/export/orders/route.ts",
    "orders"
  ],
  [
    "src/app/api/export/purchasing/route.ts",
    "purchasing"
  ],
  [
    "src/app/api/auth/meta/connect/route.ts",
    "creative"
  ],
  [
    "src/app/api/auth/meta/callback/route.ts",
    "creative"
  ],
  [
    "src/app/api/auth/google/business/connect/route.ts",
    "creative"
  ],
  [
    "src/app/api/auth/google/business/callback/route.ts",
    "creative"
  ]
] as const;
function functions(file: string) {
  const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  return source.statements.filter(ts.isFunctionDeclaration).filter(f=>f.name && f.body).map(f=>({
    name: f.name!.text,
    exported: !!f.modifiers?.some(m=>m.kind===ts.SyntaxKind.ExportKeyword),
    body: f.body!.getText(source),
  }));
}
test("each exported server action in the paid modules checks plan at the independent action boundary", () => {
  for (const [file, feature] of actions) {
    const fns=functions(file);
    const publicFns=fns.filter(f=>f.exported);
    assert.ok(publicFns.length, file);
    for (const fn of publicFns) {
      if (file.includes("/voice-studio/")) {
        assert.ok(fn.body.includes("await requireCreativeAccess()"), file + "/" + fn.name);
        assert.ok(fns.some(f=>f.name==="requireCreativeAccess" && f.body.includes('await assertPlanFeature("creative")')), file);
      } else assert.ok(fn.body.includes('await assertPlanFeature("' + feature + '")'), file + "/" + fn.name);
    }
  }
});
test("mixed-module WhatsApp pathways preserve ordinary sales/settings while gating paid handling", () => {
  const sales=functions("src/app/(app)/sales/actions.ts");
  for(const name of ["reviewWhatsAppOrder","dismissWhatsAppOrder"]) assert.ok(sales.find(f=>f.name===name)?.body.includes('await assertPlanFeature("whatsapp")'));
  assert.ok(sales.find(f=>f.name==="createSale")?.body.includes('if (whatsappOrderId) await assertPlanFeature("whatsapp")'));
  assert.ok(functions("src/app/(app)/settings/actions.ts").find(f=>f.name==="updateWhatsAppInboundSettings")?.body.includes('await assertPlanFeature("whatsapp")'));
});
test("authenticated paid exports and OAuth entrypoints use a fresh plan check", () => {
  for (const [file, feature] of routes) {
    const fn=functions(file).find(f=>f.name==="GET" && f.exported);
    assert.ok(fn?.body.includes('await hasPlanFeature("' + feature + '")'), file);
    assert.ok(fn?.body.includes("status: 403"), file);
  }
});
