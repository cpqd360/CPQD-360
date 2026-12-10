export function hasLocalImportConfirmation(args) {
  return Array.isArray(args) && args.includes("--prepare-local-import");
}
