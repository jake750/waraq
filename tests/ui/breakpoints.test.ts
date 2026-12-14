import { describe, expect, it } from "vitest";
import { startLayout } from "../../src/ui/breakpoints";

describe("startLayout", () => {
  it("phones: sidebar as it is, no side panel", () => {
    expect(startLayout(390)).toEqual({ sidebarFolded: false, readerPanel: false });
  });
  it("upright tablets: sidebar folded, side panel closed", () => {
    expect(startLayout(720)).toEqual({ sidebarFolded: true, readerPanel: false });
    expect(startLayout(800)).toEqual({ sidebarFolded: true, readerPanel: false });
    expect(startLayout(1023)).toEqual({ sidebarFolded: true, readerPanel: false });
  });
  it("landscape tablets and desktops: full sidebar, side panel open", () => {
    expect(startLayout(1024)).toEqual({ sidebarFolded: false, readerPanel: true });
    expect(startLayout(1440)).toEqual({ sidebarFolded: false, readerPanel: true });
  });
});
