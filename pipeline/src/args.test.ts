import { describe, expect, it } from "vitest";
import { Vec3FromString, parseCli } from "./args.ts";

describe("parseCli", () => {
  it("drops a leading -- forwarded by the package manager", () => {
    const { values, positionals } = parseCli(
      ["--", "a.glb", "--category", "top"],
      { category: { type: "string" } },
    );
    expect(positionals).toEqual(["a.glb"]);
    expect(values.category).toBe("top");
  });

  it("accepts a negative number as the value of a string option", () => {
    const { values } = parseCli(["--rotate", "-90,0,0", "--id", "a"], {
      rotate: { type: "string" },
      id: { type: "string" },
    });
    expect(values.rotate).toBe("-90,0,0");
    expect(values.id).toBe("a");
  });

  it("still takes --rotate=-90,0,0 and leaves tokens after -- alone", () => {
    const options = { rotate: { type: "string" as const } };
    expect(parseCli(["--rotate=-90,0,0"], options).values.rotate).toBe(
      "-90,0,0",
    );
    const { values, positionals } = parseCli(
      ["--rotate", "1,2,3", "--", "-5"],
      options,
    );
    expect(values.rotate).toBe("1,2,3");
    expect(positionals).toEqual(["-5"]);
  });

  it("does not turn a following flag into a value", () => {
    expect(() =>
      parseCli(["--rotate", "--category", "top"], {
        rotate: { type: "string" },
        category: { type: "string" },
      }),
    ).toThrow();
  });

  it("rejects unknown flags", () => {
    expect(() => parseCli(["--nope"], {})).toThrow();
  });
});

describe("Vec3FromString", () => {
  it("parses x,y,z", () => {
    expect(Vec3FromString.parse("90, 0,-45")).toEqual([90, 0, -45]);
  });

  it("rejects the wrong arity and non-numbers", () => {
    expect(Vec3FromString.safeParse("1,2").success).toBe(false);
    expect(Vec3FromString.safeParse("a,b,c").success).toBe(false);
  });

  it("rejects empty segments instead of reading them as 0", () => {
    expect(Vec3FromString.safeParse("90,,0").success).toBe(false);
    expect(Vec3FromString.safeParse(",1,2").success).toBe(false);
    expect(Vec3FromString.safeParse("1,2,").success).toBe(false);
  });

  it("parses a leading negative value", () => {
    expect(Vec3FromString.parse("-90,0,0")).toEqual([-90, 0, 0]);
  });
});
