import { test } from "node:test";
import assert from "node:assert/strict";
import { SignJWT } from "jose";
import { PrismaClient } from "@prisma/client";

const database = "postgresql://ci:ci@127.0.0.1:5432/gemlog_entitlement_ci";
const origin = "http://127.0.0.1:3200";
const secret = "gemlog-ci-only-entitlement-secret-2026";
assert.equal(process.env.GITHUB_ACTIONS, "true");
assert.equal(process.env.DATABASE_URL, database);
assert.equal(process.env.ENTITLEMENT_TEST_URL, origin);
assert.equal(process.env.AUTH_SECRET, secret);
assert.equal(process.env.PLATFORM_SUPERADMIN_PRINCIPALS, "ci-platform-business:ci-platform-staff");
assert.equal(process.env.PLATFORM_SUPERADMIN_EMAILS, "duplicate@example.invalid"); // ignored, even when present
assert.ok(!process.env.STRIPE_SECRET_KEY && !process.env.STRIPE_WEBHOOK_SECRET && !process.env.RESEND_API_KEY);
const db = new PrismaClient();
const duplicateEmail = "duplicate@example.invalid";
const targetName = "Synthetic platform target company";
const targetSlug = "ci-platform-target";

async function cookieFor(person: { id: string; businessId: string; branchId: string | null; name: string; email: string }) {
  const token = await new SignJWT({
    staffId: person.id, businessId: person.businessId, businessName: "Synthetic platform CI",
    name: person.name, email: person.email, role: "OWNER", roles: ["OWNER"], branchId: person.branchId,
  }).setProtectedHeader({alg:"HS256"}).setExpirationTime("15m").sign(new TextEncoder().encode(secret));
  return "baza_session=" + token;
}
async function fixture(businessId: string, staffId: string, email = duplicateEmail) {
  const business = await db.business.create({data:{id:businessId, name:"Synthetic "+businessId, slug:businessId, plan:"PRO"}});
  const branch = await db.branch.create({data:{businessId,name:"Synthetic main",isMain:true}});
  const staff = await db.staff.create({data:{id:staffId,businessId,branchId:branch.id,name:"Synthetic only",email,passwordHash:"unused-fixture-hash",role:"OWNER"}});
  return {business,staff,cookie:await cookieFor(staff)};
}
async function get(path: string, cookie?: string) {
  return fetch(origin+path,{headers:cookie?{cookie}:{},redirect:"manual"});
}
const entities: Record<string,string> = {"&quot;":'"',"&amp;":"&","&lt;":"<","&gt;":">","&apos;":"'","&#x27;":"'","&#39;":"'"};
const decode = (s:string) => s.replace(/&(?:quot|amp|lt|gt|apos|#x27|#39);/g, x => entities[x] || x);
function nativeForm(html:string, predicate:(f:string)=>boolean) {
  const form = [...html.matchAll(/<form\b[^>]*>[\s\S]*?<\/form>/g)].map(x=>x[0]).find(predicate);
  assert.ok(form, "Expected first-party native server-action form");
  const actionFields:[string,string][]=[];
  for (const element of form.matchAll(/<input\b[^>]*>/g)) {
    const tag = element[0];
    const name = tag.match(/\bname="([^"]*)"/)?.[1];
    if (name?.startsWith("$ACTION_")) actionFields.push([decode(name),decode(tag.match(/\bvalue="([^"]*)"/)?.[1]||"")]);
  }
  assert.ok(actionFields.some(([name])=>name.startsWith("$ACTION_ID_") || name.startsWith("$ACTION_REF_")),"Expected opaque action identifier");
  return actionFields;
}
async function postNative(fields:[string,string][], cookie:string|undefined, payload:Record<string,string>) {
  const body = new FormData();
  fields.forEach(([k,v])=>body.append(k,v));
  Object.entries(payload).forEach(([k,v])=>body.append(k,v));
  const res = await fetch(origin+"/platform-admin",{method:"POST",headers:{origin,...(cookie?{cookie}:{})},body,redirect:"manual"});
  await res.arrayBuffer();
}

test("same-email foreign tenant cannot read or invoke any platform administrator action", async () => {
  try {
    const admin = await fixture("ci-platform-business","ci-platform-staff");
    const foreign = await fixture("ci-foreign-business","ci-foreign-staff");
    const ordinary = await fixture("ci-ordinary-business","ci-ordinary-staff","ordinary@example.invalid");
    const target = await db.business.create({data:{name:targetName,slug:targetSlug,plan:"STARTER"}});
    const mismatched = await cookieFor({...admin.staff,businessId:foreign.business.id});
    const open = await get("/platform-admin",admin.cookie);
    assert.equal(open.status,200);
    const html = await open.text();
    assert.ok(html.includes(targetName) && html.includes(foreign.business.name));
    for (const person of [foreign,ordinary]) {
      const forbidden = await get("/platform-admin",person.cookie);
      assert.equal(forbidden.status,200);
      const denied = await forbidden.text();
      assert.ok(denied.includes("have access to this page"));
      assert.ok(!denied.includes(targetName));
      const privateLayout = await get("/purchasing",person.cookie);
      assert.equal(privateLayout.status,200);
      assert.ok(!(await privateLayout.text()).includes('href="/platform-admin"'));
    }
    const nav = await get("/purchasing",admin.cookie);
    assert.equal(nav.status,200);
    assert.ok((await nav.text()).includes('href="/platform-admin"'));
    for (const cookie of [undefined,mismatched]) {
      const forbidden = await get("/platform-admin",cookie);
      assert.ok([302,303,307,308].includes(forbidden.status));
      assert.ok(!((await forbidden.text()).includes(targetName)));
    }
    const create = nativeForm(html,f=>f.includes('name="businessName"') && f.includes('name="ownerPassword"'));
    const update = nativeForm(html,f=>f.includes('name="name"') && f.includes(targetSlug));
    const remove = nativeForm(html,f=>f.includes('name="confirmSlug"') && f.includes('placeholder="'+targetSlug+'"'));
    const newBusiness = {businessName:"Synthetic forbidden creation",ownerEmail:"synthetic-owner@example.invalid",ownerPassword:"SyntheticOnly#2026"};
    const unauthorizedChange = {name:"Synthetic unauthorized edit",plan:"PRO",subscriptionStatus:"ACTIVE",grantedFree:"on"};
    for (const cookie of [undefined,foreign.cookie,ordinary.cookie,mismatched]) {
      await postNative(create,cookie,newBusiness);
      await postNative(update,cookie,unauthorizedChange);
      // Valid confirmation on an empty synthetic target; denial is checked by DB state.
      await postNative(remove,cookie,{confirmSlug:targetSlug});
    }
    assert.equal(await db.business.count({where:{name:newBusiness.businessName}}),0);
    const untouched = await db.business.findUniqueOrThrow({where:{id:target.id}});
    assert.equal(untouched.name,targetName);assert.equal(untouched.plan,"STARTER");assert.equal(untouched.grantedFree,false);
    // Positive controls validate the very same action fields against the actual app.
    await postNative(update,admin.cookie,{name:"Synthetic authorized edit",plan:"BASIC",subscriptionStatus:"ACTIVE"});
    const changed=await db.business.findUniqueOrThrow({where:{id:target.id}});
    assert.equal(changed.name,"Synthetic authorized edit");assert.equal(changed.plan,"BASIC");
    await postNative(create,admin.cookie,{...newBusiness,businessName:"Synthetic authorized creation"});
    assert.equal(await db.business.count({where:{name:"Synthetic authorized creation"}}),1);
    // An active tuple's already rendered mutation must stop working after deactivation.
    await db.staff.update({where:{id:admin.staff.id},data:{active:false}});
    const inactive=await get("/platform-admin",admin.cookie);
    assert.ok([302,303,307,308].includes(inactive.status));await inactive.arrayBuffer();
    await postNative(update,admin.cookie,unauthorizedChange);
    await postNative(remove,admin.cookie,{confirmSlug:targetSlug});
    assert.equal((await db.business.findUniqueOrThrow({where:{id:target.id}})).name,"Synthetic authorized edit");
  } finally { await db.$disconnect(); }
});
