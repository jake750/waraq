import { readFileSync } from "node:fs";

const manifest = readFileSync("src-tauri/gen/android/app/src/main/AndroidManifest.xml", "utf8");

test("the camera app is named, or Android 11 and later hide it and a photo opens the picture picker", () => {
  const queries = manifest.match(/<queries>[\s\S]*?<\/queries>/)?.[0] ?? "";
  expect(queries).toContain("android.media.action.IMAGE_CAPTURE");
});
