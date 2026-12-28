import { test } from "node:test";
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";

const base=process.env.AURA_CORS_TEST_URL;
assert.equal(process.env.GITHUB_ACTIONS,"true");
assert.equal(base,"http://127.0.0.1:3250");
assert.equal(process.env.DATABASE_URL,"postgresql://ci:ci@127.0.0.1:5432/aura_enquiry_ci");
assert.equal(process.env.AUTH_SECRET,"synthetic-ci-aura-enquiry-no-live-provider-2026");
// No live credentials or customer contact. Valid-form POST is only used with a rejected foreign origin;
// accepted origins only receive invalid/honeypot forms that fail before ticket creation.
assert.ok(!process.env.RESEND_API_KEY&&!process.env.GOOGLE_AI_API_KEY&&!process.env.ANTHROPIC_API_KEY&&!process.env.STRIPE_SECRET_KEY);
const url=base+"/api/platform/enquiry";
const db=new PrismaClient();
const allowed=["https://aura.baza-boutique.com","https://auralabos.tech","https://www.auralabos.tech"];
function responseCors(r:Response, origin:string|null) {
  assert.equal(r.headers.get("access-control-allow-origin"),origin);
  assert.equal(r.headers.get("access-control-allow-credentials"),null);
  assert.ok(r.headers.get("vary")?.toLowerCase().split(",").map(s=>s.trim()).includes("origin"));
  assert.equal(r.headers.get("cache-control"),"no-store");
}
test("the actual desk advertises readiness and never opens tickets for the guarded test paths", async()=>{
  try {
    assert.equal(await db.supportTicket.count(),0);
    for(const origin of allowed) {
      const get=await fetch(url,{headers:{origin}});
      assert.equal(get.status,200);responseCors(get,origin);
      assert.deepEqual(await get.json(),{open:true});
      const invalid=await fetch(url,{method:"POST",headers:{origin},body:new FormData()});
      assert.equal(invalid.status,400);responseCors(invalid,origin);
      assert.equal(typeof (await invalid.json()).error,"string");
      const honeypot=new FormData();honeypot.set("website","synthetic-ci-bot");
      const spam=await fetch(url,{method:"POST",headers:{origin},body:honeypot});
      assert.equal(spam.status,429);responseCors(spam,origin);await spam.json();
    }
    for(const origin of [null,"https://auralabos.tech.attacker.invalid","https://evil-auralabos.tech","http://auralabos.tech","null"]) {
      const headers:Record<string,string>=origin?{origin}:{};
      const status=await fetch(url,{headers});
      assert.equal(status.status,200);responseCors(status,null);await status.json();
      const rejected=new FormData();
      for(const [k,v] of Object.entries({name:"Synthetic CI",email:"aura-ci@example.invalid",want:"Sell a system with you",message:"Synthetic rejected-origin control only."})) rejected.set(k,v);
      const post=await fetch(url,{method:"POST",headers,body:rejected});
      assert.equal(post.status,403);responseCors(post,null);await post.json();
    }
    assert.equal(await db.supportTicket.count(),0,"No guarded case may write an enquiry");
    assert.equal(await db.supportMessage.count(),0,"No guarded case may write a message");
  } finally { await db.$disconnect(); }
});
