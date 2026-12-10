import test from "node:test";
import assert from "node:assert/strict";
import { validateTextMenu } from "../../functions/_shared/menu-validation.mjs";

test("accepts structured menu with accents, emoji, breaks, emphasis, lists and separator", () => {
  const result = validateTextMenu({ blocks: [
    { type: "paragraph", runs: [{ type: "bold", text: "CARDÁPIO 🍊" }, { type: "break" }, { type: "italic", text: "R$ 24,90" }] },
    { type: "list", ordered: false, items: [[{ type: "text", text: "Pernil" }]] },
    { type: "separator" },
  ] });
  assert.equal(result.blocks[0].runs[0].text, "CARDÁPIO 🍊");
});
test("rejects unsupported html and dangerous URLs", () => {
  assert.throws(() => validateTextMenu({ blocks: [{ type: "paragraph", runs: [{ type: "text", text: "<script>x</script>" }] }] }));
  assert.throws(() => validateTextMenu({ blocks: [{ type: "paragraph", runs: [{ type: "text", text: "javascript:alert(1)" }] }] }));
});
test("rejects empty menus and excessive structure", () => {
  assert.throws(() => validateTextMenu({ blocks: [] }));
  assert.throws(() => validateTextMenu({ blocks: [{ type: "paragraph", runs: [{ type: "text", text: "x".repeat(18001) }] }] }));
  assert.throws(() => validateTextMenu({ blocks: [{ type: "wat" }] }));
});

