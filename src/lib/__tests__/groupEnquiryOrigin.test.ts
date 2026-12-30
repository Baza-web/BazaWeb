import { test } from "node:test";
import assert from "node:assert/strict";
import { groupEnquiryHeaders, isGroupEnquiryOrigin } from "../groupEnquiryOrigin";

const allowed=["https://aura.baza-boutique.com","https://auralabos.tech","https://www.auralabos.tech"];
test("existing Aura origin and both assigned custom domains are exact first-party origins", () => {
  for (const origin of allowed) {
    assert.equal(isGroupEnquiryOrigin(origin),true);
    assert.deepEqual(groupEnquiryHeaders(origin), {
      "Cache-Control":"no-store", Vary:"Origin", "Access-Control-Allow-Origin":origin,
    });
  }
});
test("unknown, missing, insecure and suffix-lookalike origins never receive CORS", () => {
  for (const origin of [null, "null", "http://auralabos.tech", "https://auralabos.tech.attacker.invalid", "https://evil-auralabos.tech", "https://auralabos.tech:443", "https://auralabos.tech/", "https://auralab.baza-boutique.com", "*"]) {
    assert.equal(isGroupEnquiryOrigin(origin),false);
    assert.deepEqual(groupEnquiryHeaders(origin),{"Cache-Control":"no-store",Vary:"Origin"});
  }
});
