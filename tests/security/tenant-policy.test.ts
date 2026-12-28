import test from "node:test";
import assert from "node:assert/strict";
import {
  applyTenantScope,
  TENANT_UNSCOPED_MODELS,
  TENANT_WHERE_SCOPED_OPERATIONS,
  TENANT_CREATE_SCOPED_OPERATIONS,
  TENANT_UNSCOPED_WITHOUT_CONTEXT,
} from "../../src/lib/tenantSecurityPolicy";

test("Business is the only explicitly unscoped Prisma model", () => {
  assert.deepEqual(TENANT_UNSCOPED_MODELS, ["Business"]);
});

test("read, aggregate, update and delete operations are covered by tenant where policy", () => {
  for (const operation of ["findFirst","findFirstOrThrow","findUnique","findUniqueOrThrow","findMany","count","aggregate","groupBy","update","updateMany","delete","deleteMany"]) {
    assert.ok((TENANT_WHERE_SCOPED_OPERATIONS as readonly string[]).includes(operation), operation);
  }
});

test("create, bulk create and upsert operations are covered by tenant data policy", () => {
  for (const operation of ["create","createMany","createManyAndReturn","upsert"]) {
    assert.ok((TENANT_CREATE_SCOPED_OPERATIONS as readonly string[]).includes(operation), operation);
  }
});

test("no-session query behavior is explicitly marked for caller-owned tenant resolution", () => {
  assert.equal(TENANT_UNSCOPED_WITHOUT_CONTEXT, "EXPLICIT_CALLER_RESPONSIBILITY");
});

test("foreign tenant filters cannot override the verified tenant on reads or mutations", () => {
  for (const operation of TENANT_WHERE_SCOPED_OPERATIONS) {
    const input = { where: { businessId: "tenant-attacker", id: "foreign-row" } };
    const output = applyTenantScope("Order", operation, input, "tenant-verified");
    assert.equal(output.where.businessId, "tenant-verified", operation);
    assert.equal(input.where.businessId, "tenant-attacker", "input must not be mutated");
  }
});

test("create and bulk-create payloads overwrite spoofed tenant identifiers", () => {
  const create = applyTenantScope("Order", "create", { data: { businessId: "tenant-attacker", orderNumber: "A1" } }, "tenant-verified");
  assert.equal(create.data.businessId, "tenant-verified");

  const many = applyTenantScope("Order", "createMany", { data: [{ businessId: "tenant-attacker" }, { businessId: "tenant-other" }] }, "tenant-verified");
  assert.deepEqual(many.data.map((row: { businessId: string }) => row.businessId), ["tenant-verified", "tenant-verified"]);

  const objectMany = applyTenantScope("Order", "createManyAndReturn", { data: { businessId: "tenant-attacker" } }, "tenant-verified");
  assert.equal(objectMany.data.businessId, "tenant-verified");
});

test("upsert scopes its selector and create branch to the verified tenant", () => {
  const output = applyTenantScope("Order", "upsert", {
    where: { businessId: "tenant-attacker", id: "foreign-row" },
    create: { businessId: "tenant-attacker", orderNumber: "A1" },
    update: { status: "CANCELLED" },
  }, "tenant-verified");
  assert.equal(output.where.businessId, "tenant-verified");
  assert.equal(output.create.businessId, "tenant-verified");
  assert.equal(output.update.status, "CANCELLED");
});

test("Business exemption and missing tenant context preserve caller-owned queries", () => {
  const input = { where: { businessId: "explicit-tenant" } };
  assert.equal(applyTenantScope("Business", "findMany", input, "tenant-verified"), input);
  assert.equal(applyTenantScope("Order", "findMany", input, null), input);
});
