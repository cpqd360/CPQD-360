const MAX_BYTES = 60 * 1024;
const MAX_CHARACTERS = 18000;
const MAX_BLOCKS = 300;
const MAX_RUNS = 3000;
const ALLOWED_RUN_TYPES = new Set(["text", "bold", "italic", "boldItalic", "break"]);

function hasOnlyKeys(value, allowed) {
  return value && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).every(key => allowed.includes(key));
}

function validateRun(run, totals) {
  if (!hasOnlyKeys(run, ["type", "text"]) || !ALLOWED_RUN_TYPES.has(run.type)) throw new Error("unsupported_run");
  if (run.type === "break") {
    if (Object.keys(run).length !== 1) throw new Error("invalid_break");
    totals.runs++;
    return { type: "break" };
  }
  if (Object.keys(run).length !== 2 || typeof run.text !== "string" || !run.text.length) throw new Error("invalid_text");
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\r\n]/.test(run.text)) throw new Error("invalid_text");
  if (/<\s*\/?\s*(?:script|style|iframe|object|embed|svg|math|img)\b|<\s*\/?[a-z][^>]*>|\bon\w+\s*=|\b(?:javascript|vbscript)\s*:|\bdata\s*:\s*(?:text\/html|application\/xhtml\+xml|image\/svg\+xml|application\/javascript)/i.test(run.text)) {
    throw new Error("unsafe_text");
  }
  totals.characters += [...run.text].length;
  totals.runs++;
  return { type: run.type, text: run.text };
}

export function validateTextMenu(content) {
  if (!hasOnlyKeys(content, ["blocks"]) || Object.keys(content).length !== 1 ||
      !Array.isArray(content.blocks) || content.blocks.length < 1 || content.blocks.length > MAX_BLOCKS) {
    throw new Error("invalid_menu");
  }
  const totals = { characters: 0, runs: 0 };
  const blocks = content.blocks.map(block => {
    if (!block || typeof block !== "object" || Array.isArray(block) || typeof block.type !== "string") throw new Error("invalid_block");
    if (block.type === "separator") {
      if (Object.keys(block).length !== 1) throw new Error("invalid_separator");
      return { type: "separator" };
    }
    if (block.type === "paragraph") {
      if (!hasOnlyKeys(block, ["type", "runs"]) || Object.keys(block).length !== 2 || !Array.isArray(block.runs)) throw new Error("invalid_paragraph");
      return { type: "paragraph", runs: block.runs.map(run => validateRun(run, totals)) };
    }
    if (block.type === "list") {
      if (!hasOnlyKeys(block, ["type", "ordered", "items"]) || Object.keys(block).length !== 3 ||
          typeof block.ordered !== "boolean" || !Array.isArray(block.items) || block.items.length < 1 || block.items.length > 100) {
        throw new Error("invalid_list");
      }
      return { type: "list", ordered: block.ordered, items: block.items.map(item => {
        if (!Array.isArray(item)) throw new Error("invalid_list_item");
        return item.map(run => validateRun(run, totals));
      }) };
    }
    throw new Error("unsupported_block");
  });
  const hasText = blocks.some(block => block.type === "paragraph"
    ? block.runs.some(run => run.type !== "break" && run.text.trim())
    : block.type === "list" && block.items.some(item => item.some(run => run.type !== "break" && run.text.trim())));
  const normalized = { blocks };
  if (!totals.characters || totals.characters > MAX_CHARACTERS || !hasText || totals.runs > MAX_RUNS ||
      new TextEncoder().encode(JSON.stringify(normalized)).length > MAX_BYTES) throw new Error("menu_too_large_or_empty");
  return normalized;
}

