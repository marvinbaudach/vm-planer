import {
  MAX_SIGN_SIZE,
  MIN_SIGN_SIZE,
  defaultSign,
  type Sign,
} from "@vm-planner/wall";
import { act, cleanup, fireEvent } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ApiResult } from "../../src/wall/api.ts";
import { deferred } from "./fake-api.ts";
import {
  exampleOverrides,
  inSidebar,
  mountStep2,
  type Step2,
} from "./step2-mount.tsx";
import { REGION } from "./world.ts";

beforeEach(() => {
  URL.createObjectURL = () => "blob:step2-sign-block";
  URL.revokeObjectURL = () => undefined;
});

afterEach(cleanup);

const SIGN: Sign = { x: 0.4, y: 0.3, size: 0.05, shown: true };

const mount = (sign?: Sign): Promise<Step2> =>
  mountStep2({
    ...exampleOverrides(),
    ...(sign === undefined ? {} : { sign }),
  });

const box = (): HTMLInputElement =>
  inSidebar().getByRole<HTMLInputElement>("checkbox", {
    name: "Schriftzug der Marke zeigen",
  });

const slider = (): HTMLInputElement =>
  inSidebar().getByRole<HTMLInputElement>("slider", { name: "Grösse" });

const signOf = (step2: Step2): Sign | undefined =>
  step2.store.getState().project.sign;

describe("the block «Schriftzug»", () => {
  it("sits between «Licht» and «Aufbau zurücksetzen», with the page text", async () => {
    await mount();
    const group = inSidebar().getByRole("group", { name: "Schriftzug" });
    expect(
      inSidebar().getByRole("heading", { name: "Schriftzug" }),
    ).toBeTruthy();
    expect(group.textContent).toContain("Schriftzug der Marke zeigen");
    expect(group.textContent).toContain(
      "Die KI malt ihn nicht: Er wird nach dem Rendern exakt eingesetzt.",
    );
    const light = inSidebar().getByRole("heading", { name: /^Licht/ });
    const reset = inSidebar().getByRole("button", {
      name: "Aufbau zurücksetzen",
    });
    const order = (a: Node, b: Node): boolean =>
      (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    expect(order(light, group)).toBe(true);
    expect(order(group, reset)).toBe(true);
  });

  it("is unticked without a sign, and shows no slider", async () => {
    await mount();
    expect(box().checked).toBe(false);
    expect(inSidebar().queryByRole("slider", { name: "Grösse" })).toBeNull();
  });

  it("writes defaultSign on the first tick", async () => {
    const step2 = await mount();
    fireEvent.click(box());
    expect(signOf(step2)).toEqual(defaultSign(REGION));
    expect(box().checked).toBe(true);
    expect(slider().value).toBe(String(defaultSign(REGION).size));
    expect(step2.store.getState().history.past).toHaveLength(1);
  });

  it("keeps the place when unticked, and restores it when ticked again", async () => {
    const step2 = await mount(SIGN);
    expect(box().checked).toBe(true);
    fireEvent.click(box());
    expect(signOf(step2)).toEqual({ ...SIGN, shown: false });
    expect(box().checked).toBe(false);
    expect(inSidebar().queryByRole("slider", { name: "Grösse" })).toBeNull();
    fireEvent.click(box());
    expect(signOf(step2)).toEqual(SIGN);
  });

  it("does not write the default over a hidden sign's place", async () => {
    const step2 = await mount({ ...SIGN, x: 0.55, size: 0.08, shown: false });
    fireEvent.click(box());
    expect(signOf(step2)).toEqual({ ...SIGN, x: 0.55, size: 0.08 });
  });

  it("writes the size with the slider, its steps in a row as one undo step", async () => {
    const step2 = await mount(SIGN);
    expect(slider().min).toBe(String(MIN_SIGN_SIZE));
    expect(slider().max).toBe(String(MAX_SIGN_SIZE));
    fireEvent.change(slider(), { target: { value: "0.07" } });
    fireEvent.change(slider(), { target: { value: "0.09" } });
    expect(signOf(step2)).toEqual({ ...SIGN, size: 0.09 });
    expect(step2.store.getState().history.past).toHaveLength(1);
    act(() => {
      step2.store.getState().undo();
    });
    expect(signOf(step2)).toEqual(SIGN);
  });

  it("names the size in percent of the photo's width", async () => {
    await mount({ ...SIGN, size: 0.07 });
    expect(
      inSidebar().getByRole("group", { name: "Schriftzug" }).textContent,
    ).toContain("7 %");
  });

  it("is inert while the AI stocks the wall", async () => {
    const answer =
      deferred<ApiResult<{ placements: never[]; notes: never[] }>>();
    const step2 = await mountStep2(
      { ...exampleOverrides(), sign: SIGN },
      { arrange: () => answer.promise },
    );
    let running: Promise<void> = Promise.resolve();
    act(() => {
      running = step2.store.getState().arrange();
    });
    expect(box().matches(":disabled")).toBe(true);
    expect(slider().matches(":disabled")).toBe(true);
    await act(async () => {
      answer.resolve({ ok: true, value: { placements: [], notes: [] } });
      await running;
    });
    expect(box().matches(":disabled")).toBe(false);
    expect(slider().matches(":disabled")).toBe(false);
  });

  it("stays usable while a fixture draft is open", async () => {
    const step2 = await mount(SIGN);
    act(() => {
      step2.store.getState().startDraft("table");
    });
    expect(box().matches(":disabled")).toBe(false);
    fireEvent.click(box());
    expect(signOf(step2)?.shown).toBe(false);
  });
});
