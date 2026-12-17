// @vitest-environment happy-dom
import { expect, test, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let attempt = 0;
const install = vi.fn(async () => {
  attempt++;
  if (attempt === 1) throw new Error("install");
});
vi.mock("../../src/update/native", () => ({
  currentVersion: () => Promise.resolve("1.0.0"),
  checkForUpdate: () => Promise.resolve({ version: "1.1.0", install }),
}));

test("a failed install keeps the version to try again, instead of saying the check failed", async () => {
  const { useUpdates } = await import("../../src/update/useUpdates");
  let u!: ReturnType<typeof useUpdates>;
  const Probe = () => {
    u = useUpdates();
    return null;
  };
  const root = createRoot(document.createElement("div"));
  await act(async () => root.render(createElement(Probe)));
  await act(async () => u.check());
  expect(u.state.status).toBe("available");
  await act(async () => u.install());
  expect(u.state).toMatchObject({ status: "failed", found: { version: "1.1.0" } });
  await act(async () => u.install()); // the same button tries again
  expect(install).toHaveBeenCalledTimes(2);
  expect(u.state.status).toBe("available");
  root.unmount();
});
