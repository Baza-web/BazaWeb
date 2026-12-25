import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { houseShop } from "../houseShops";

test("the owner's shops have their pictures, however the name is written", () => {
  for (const name of ["Baza Boutique", "Gem Boutique", "Ceylon Gem Boutique", "SILVER BOUTIQUE", "Maison D'or", "Maison D’or", "ThaiLanka Gems", "Thai Lanka Gems", "GemLog OS", "GemLogOS"]) {
    const shop = houseShop("default-business", name);
    assert.ok(shop, name);
    for (const file of [shop.computer, shop.phone, shop.logo]) assert.ok(existsSync(`public${file}`), file);
  }
});
test("nobody else gets them", () => {
  assert.equal(houseShop("another-business", "Silver Boutique"), null);
  assert.equal(houseShop("default-business", "constructor"), null);
  assert.equal(houseShop("default-business", "New brand"), null);
});
test("the jewellery shops are told apart by what they are for", () => {
  const of = (name: string) => houseShop("default-business", name);
  assert.match(of("Silver Boutique")!.line!, /made for you/);
  assert.match(of("Baza Boutique")!.line!, /Ready-made/);
  assert.match(of("Maison D'or")!.line!, /high-end/);
  assert.deepEqual(["Silver Boutique", "Baza Boutique", "Maison D'or", "Gem Boutique"].filter((n) => of(n)!.personal), ["Silver Boutique"]);
});
