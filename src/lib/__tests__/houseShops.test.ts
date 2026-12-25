import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { houseShop } from "../houseShops";

test("the owner's shops have their pictures, however the name is written", () => {
  for (const name of ["Baza Boutique", "Gem Boutique", "Ceylon Gem Boutique", "SILVER BOUTIQUE", "Maison D'or", "Maison D’or", "ThaiLanka Gems", "Thai Lanka Gems", "GemLog OS", "GemLogOS"]) {
    const shop = houseShop("default-business", name);
    assert.ok(shop, name);
    for (const file of Object.values(shop)) assert.ok(existsSync(`public${file}`), file);
  }
});
test("nobody else gets them", () => {
  assert.equal(houseShop("another-business", "Silver Boutique"), null);
  assert.equal(houseShop("default-business", "constructor"), null);
  assert.equal(houseShop("default-business", "New brand"), null);
});
