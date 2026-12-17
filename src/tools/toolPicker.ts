export { foldText, matchWords as matchTool } from "../text/fold";

/** How many recently used tools the Tools screen shows. */
export const RECENT_TOOLS = 3;

/** A tool's one-line description, as in the list ("merge" → strings.toolMergeSub), shown under its title. */
export function toolSub(strings: object, tool: string): string | undefined {
  const sub = (strings as Record<string, unknown>)[`tool${tool[0].toUpperCase()}${tool.slice(1)}Sub`];
  return typeof sub === "string" ? sub : undefined;
}
