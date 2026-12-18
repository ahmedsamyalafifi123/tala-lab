import { describe, expect, it } from "vitest";
import { canEditLabData } from "./roles";

describe("canEditLabData", () => {
  it.each(["manager", "lab_admin", "lab_staff"])("lets %s edit lab data", (role) => {
    expect(canEditLabData(role)).toBe(true);
  });

  it.each(["lab_viewer", "unknown", null, undefined])("keeps %s read-only", (role) => {
    expect(canEditLabData(role)).toBe(false);
  });
});
