import assert from "node:assert/strict";
import { test } from "node:test";
import { Prisma } from "@prisma/client";
import { deletionOrder } from "../deletionOrder";

const models = Prisma.dmmf.datamodel.models;

test("every table of a business is emptied, after the tables that need it", () => {
  const order = deletionOrder(models);
  const scoped = models.filter((m) => m.fields.some((f) => f.name === "businessId")).map((m) => m.name);
  assert.deepEqual(scoped.filter((name) => !order.includes(name)).sort(), ["PlatformClient", "SupportTicket"]);
  const before = (a: string, b: string) => assert.ok(order.indexOf(a) < order.indexOf(b), `${a} before ${b}`);
  before("Sale", "Customer");
  before("SaleItem", "InventoryItem");
  before("Expense", "Staff");
  before("Sale", "Branch"); // a person can do without a branch, a sale can't
  // The same single-word id everywhere: the emptying keeps one Staff and one Branch row by it.
  for (const name of order) assert.ok(models.find((m) => m.name === name)!.fields.some((f) => f.name === "id" && f.isId), `${name} has an id`);
  for (const name of order) assert.equal(models.find((m) => m.name === name)!.dbName, null, `${name} is its table's name`);
});

test("tables that need each other are refused, not half emptied", () => {
  const link = (type: string) => ({ name: type.toLowerCase(), kind: "object", type, isRequired: true, relationFromFields: ["x"] });
  const id = { name: "businessId", kind: "scalar", type: "String", isRequired: true };
  assert.throws(() => deletionOrder([{ name: "A", fields: [id, link("B")] }, { name: "B", fields: [id, link("A")] }]), /hold each other/);
});
