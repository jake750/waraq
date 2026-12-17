import { crashDetails } from "../../src/shell/ErrorBoundary";

test("crash details name the screen, the error and the top of its stack", () => {
  const e = new TypeError("x is undefined");
  e.stack = "TypeError: x is undefined\n    at a (app.js:1:2)\n    at b (app.js:3:4)\n    at c (app.js:5:6)\n    at d (app.js:7:8)";
  expect(crashDetails(e, "tools")).toBe("Waraq crashed on tools\nTypeError: x is undefined\nat a (app.js:1:2)\nat b (app.js:3:4)\nat c (app.js:5:6)");
  expect(crashDetails("boom", "home")).toBe("Waraq crashed on home\nboom");
});
