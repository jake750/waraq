import { expect, test } from "vitest";
import { plainNotes } from "../../src/update/notes";

test("release notes lose their Markdown", () => {
  const md = "## What's new\r\n\r\n\r\n- **Faster** search\n* See [the docs](https://x.y) and `Ctrl+G`\n\n<sub>built</sub>";
  expect(plainNotes(md)).toBe("What's new\n\n• Faster search\n• See the docs and Ctrl+G\n\nbuilt");
});

test("plain text stays as it is", () => {
  expect(plainNotes("تحسينات في القارئ")).toBe("تحسينات في القارئ");
});
