declare module '*.mjs' {
  const nitro: { fetch: ExportedHandlerFetchHandler<WrappedEnv> }
  export default nitro
}
