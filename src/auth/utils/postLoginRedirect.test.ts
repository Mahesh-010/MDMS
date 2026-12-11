import { describe, expect, it } from "vitest";
import { getPostLoginRedirect } from "./postLoginRedirect";

describe("getPostLoginRedirect", () => {
  it("uses the signed-in user's dashboard when the requested route belongs to another role", () => {
    expect(
      getPostLoginRedirect("customer", { pathname: "/enterprise/dashboard" }),
    ).toBe("/user/dashboard");
  });

  it("preserves an allowed route and its query and hash", () => {
    expect(
      getPostLoginRedirect("zoneAdmin", {
        pathname: "/zone/reports",
        search: "?range=month",
        hash: "#summary",
      }),
    ).toBe("/zone/reports?range=month#summary");
  });

  it("allows the shared profile route for every role", () => {
    expect(
      getPostLoginRedirect("enterprise", { pathname: "/profile" }),
    ).toBe("/profile");
  });

  it("uses the dashboard when there is no valid requested route", () => {
    expect(getPostLoginRedirect("enterprise", null)).toBe(
      "/enterprise/dashboard",
    );
    expect(
      getPostLoginRedirect("customer", { pathname: "//example.com" }),
    ).toBe("/user/dashboard");
  });
});
