import { matchesName, recentTip } from "../../src/shell/RecentList";

test("recent filter ignores case and Arabic marks", () => {
  expect(matchesName("تَقْرِير السنة.pdf", "تقرير")).toBe(true);
  expect(matchesName("Report.PDF", "report")).toBe(true);
  expect(matchesName("كتاب.pdf", "تقرير")).toBe(false);
});

test("a row's tooltip is the path on disk, or the name for an Android address", () => {
  const base = { key: "k", name: "كتاب.pdf", openedAt: 0, lastPage: 1 };
  expect(recentTip({ ...base, ref: { kind: "path", path: "C:\\Docs\\كتاب.pdf" } })).toBe("C:\\Docs\\كتاب.pdf");
  expect(recentTip({ ...base, ref: { kind: "uri", uri: "content://media/external/file/42" } })).toBe("كتاب.pdf");
  expect(recentTip({ ...base, ref: { kind: "path", path: "dev:/fixtures/a.pdf" } })).toBe("كتاب.pdf");
});
