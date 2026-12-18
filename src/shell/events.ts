// Window events between screens that are loaded apart (ToolsScreen is split out of the main bundle).

/** A tool's result asks App to open it in the reader; detail: its DocRef. */
export const OPEN_DOC = "waraq-open-doc";
/** App hands files dropped on the window to the tool that waits for them; detail: DocRef[]. */
export const TOOL_DROP = "waraq-tool-drop";
/** Home (phones, where Settings has no tab) asks the layout to open Settings. */
export const OPEN_SETTINGS = "waraq-open-settings";
