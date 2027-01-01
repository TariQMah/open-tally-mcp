/** An icon file imported with `{ type: "file" }`, which also embeds it in the EXE. */
declare module "*.ico" {
  const path: string;
  export default path;
}
