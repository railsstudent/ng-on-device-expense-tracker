export function resolveWasmPath(wasmDir: string, win: Window | null): string {
  const baseUri = win?.document?.baseURI;
  return baseUri ? new URL(wasmDir, baseUri).href : wasmDir;
}
