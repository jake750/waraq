import { expect, test } from "vitest";
import { dueBetween, dueOf, nextDue } from "../../src/notes/reminders";
import { dayOf, localInput, nextTime, quickTimes } from "../../src/notes/time";

const t = (s: string) => new Date(s).getTime();

test("a monthly time on the 31st takes a short month's last day and comes back", () => {
  const at = t("2026-01-31T09:00");
  expect(localInput(nextTime(at, "month", t("2026-02-01T00:00")))).toBe("2026-02-28T09:00");
  expect(localInput(nextTime(at, "month", t("2026-03-01T00:00")))).toBe("2026-03-31T09:00");
  expect(localInput(nextTime(at, "day", at))).toBe("2026-02-01T09:00");
  expect(localInput(nextTime(at, "week", at))).toBe("2026-02-07T09:00");
});
test("tonight is offered only while it is ahead", () => {
  expect(quickTimes(t("2026-05-04T10:00")).map((q) => q.key)).toEqual(["hour", "tonight", "tomorrow", "week"]);
  expect(quickTimes(t("2026-05-04T21:00")).map((q) => q.key)).toEqual(["hour", "tomorrow", "week"]);
  expect(dayOf(t("2026-05-04T23:59"))).toBe("2026-05-04");
});
test("a reminder comes due once between two looks; a repeating one again the next day", () => {
  const once = { id: "a", title: "", at: t("2026-05-04T10:00") };
  const daily = { ...once, id: "b", repeat: "day" as const };
  const due = (from: string, to: string) => dueBetween([once, daily], t(from), t(to)).map((d) => d.id);
  expect(due("2026-05-04T09:59", "2026-05-04T10:00")).toEqual(["a", "b"]);
  expect(due("2026-05-04T10:00", "2026-05-04T10:01")).toEqual([]);
  expect(due("2026-05-05T09:59", "2026-05-05T10:01")).toEqual(["b"]);
  expect(nextDue(once, once.at)).toBeNull();
});
test("hidden and deleted notes never reach the alarms", () => {
  const n = { id: "x", title: "", snippet: "سطر أول\nثان", remind: { at: 5 } };
  expect(dueOf([n, { ...n, trashed: 1 }, { ...n, sealed: true }])).toEqual([{ id: "x", title: "سطر أول", at: 5, repeat: undefined }]);
});
