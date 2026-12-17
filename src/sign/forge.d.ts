// node-forge's core module, typed as the whole library: sign.ts loads the parts it uses beside it.
declare module "node-forge/lib/forge" {
  import forge from "node-forge";
  export default forge;
}
