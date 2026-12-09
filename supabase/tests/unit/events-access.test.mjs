import test from "node:test";
import assert from "node:assert/strict";
import { isEventManagerProfile } from "../../../events-access.mjs";

test("active Admin Geral with global scope can manage Events", () => {
  assert.equal(isEventManagerProfile({ perfil: "admin_geral", escopo: "global", status: "ativo" }), true);
});

test("Admin Geral with another scope cannot manage Events", () => {
  assert.equal(isEventManagerProfile({ perfil: "admin_geral", escopo: "polis", status: "ativo" }), false);
});

test("any active Pólis profile can manage Events without a scope check", () => {
  assert.equal(isEventManagerProfile({ perfil: "polis", escopo: "outro-escopo", status: "ativo" }), true);
});

test("blocked Pólis, restaurants and visitors cannot manage Events", () => {
  assert.equal(isEventManagerProfile({ perfil: "polis", escopo: "polis", status: "bloqueado" }), false);
  assert.equal(isEventManagerProfile({ perfil: "restaurante", escopo: "leCafe", status: "ativo" }), false);
  assert.equal(isEventManagerProfile(null), false);
});
