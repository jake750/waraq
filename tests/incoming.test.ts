import { incomingTaker, type Incoming } from "../src/files/incoming";

const now = () => Promise.resolve();

test("passes waiting files on, and nothing when there are none", async () => {
  const got: Incoming[] = [];
  const queue: Incoming[] = [{ uris: ["content://a"], view: true }];
  const take = incomingTaker(async () => queue.shift() ?? { uris: [], view: false }, (g) => got.push(g), now);
  await take();
  await take();
  expect(got).toEqual([{ uris: ["content://a"], view: true }]);
});

test("a plugin that isn't ready at launch doesn't lose the file", async () => {
  const got: Incoming[] = [];
  let calls = 0;
  const take = incomingTaker(
    async () => {
      if (++calls < 3) throw new Error("not ready");
      return { uris: ["content://a"], view: true };
    },
    (g) => got.push(g),
    now,
  );
  await take();
  expect(got).toHaveLength(1);
  expect(calls).toBe(3);
});

test("gives up in the end", async () => {
  let calls = 0;
  await incomingTaker(() => (calls++, Promise.reject(new Error("no"))), () => {}, now, 4)();
  expect(calls).toBe(4);
});

test("a launcher shortcut with no files is passed on too", async () => {
  const got: Incoming[] = [];
  await incomingTaker(async () => ({ uris: [], view: false, shortcut: "last" }), (g) => got.push(g))();
  await incomingTaker(async () => ({ uris: [], view: false }), (g) => got.push(g))();
  expect(got).toEqual([{ uris: [], view: false, shortcut: "last" }]);
});
