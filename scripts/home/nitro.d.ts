declare module '*.mjs' {
  const nitro: { fetch: ExportedHandlerFetchHandler<WrappedEnv> }
  export default nitro
}

declare module '*.wasm?module' {
  const wasm: WebAssembly.Module
  export default wasm
}
