import test from "node:test";
import assert from "node:assert/strict";
import { getRoleSecurityMatrix } from "../../src/lib/rbac";

const matrix = new Map(getRoleSecurityMatrix().map((row) => [row.role, row]));

test("only Owner and Admin receive company-wide staff administration", () => {
  assert.equal(matrix.get("OWNER")?.manageStaff, true);
  assert.equal(matrix.get("ADMIN")?.manageStaff, true);
  for (const role of ["MANAGER","SALES","ACCOUNTANT","CRAFTSMAN","CREATIVE"] as const) {
    assert.equal(matrix.get(role)?.manageStaff, false, role);
  }
});

test("role matrix preserves least-privilege inventory, accounting and repair policy", () => {
  assert.equal(matrix.get("SALES")?.manageInventory, true);
  assert.equal(matrix.get("CRAFTSMAN")?.manageInventory, false);
  assert.equal(matrix.get("ACCOUNTANT")?.manageAccounting, true);
  assert.equal(matrix.get("SALES")?.manageAccounting, false);
  assert.equal(matrix.get("CRAFTSMAN")?.editDeleteRepairs, false);
  assert.equal(matrix.get("ADMIN")?.editDeleteRepairs, true);
});

test("all seven supported roles are represented exactly once", () => {
  assert.deepEqual([...matrix.keys()].sort(), ["ACCOUNTANT","ADMIN","CRAFTSMAN","CREATIVE","MANAGER","OWNER","SALES"].sort());
});
