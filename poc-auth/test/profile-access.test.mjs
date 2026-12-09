import test from "node:test";
import assert from "node:assert/strict";
import { evaluateProfileAccess } from "../supabase/functions/_shared/profile-access.mjs";

test("only active global Admin Geral gets administrative capability", () => {
  assert.deepEqual(
    evaluateProfileAccess({ role: "admin_geral", scope_key: "global", status: "active" }),
    { active: true, validScope: true, canManageUsers: true },
  );
  assert.equal(evaluateProfileAccess({ role: "admin_geral", scope_key: "leCafe", status: "active" }).canManageUsers, false);
  assert.equal(evaluateProfileAccess({ role: "admin_geral", scope_key: "global", status: "blocked" }).canManageUsers, false);
});

test("restaurant scope is valid but never grants admin capability", () => {
  const access = evaluateProfileAccess({ role: "restaurante", scope_key: "leCafe", status: "active" });
  assert.deepEqual(access, { active: true, validScope: true, canManageUsers: false });
});

test("invalid role, scope, or status does not grant access", () => {
  assert.deepEqual(
    evaluateProfileAccess({ role: "restaurante", scope_key: "villani", status: "blocked" }),
    { active: false, validScope: true, canManageUsers: false },
  );
  assert.deepEqual(
    evaluateProfileAccess({ role: "restaurante", scope_key: "global", status: "active" }),
    { active: true, validScope: false, canManageUsers: false },
  );
});
