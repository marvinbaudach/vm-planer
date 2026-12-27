import type { RenderCheck, RenderFinding } from "@vm-planner/wall";
import { cleanup, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import type { ApiResult } from "../../src/wall/api.ts";
import { deferred, pngBlob } from "./fake-api.ts";
import { inSidebar, mountStep3 } from "./step3-mount.tsx";

afterEach(cleanup);

const CORRECT = "Mit Korrektur neu rendern";
const CHECK_BUTTON = "Render prüfen";

const finding = (
  text: string,
  severity: RenderFinding["severity"],
): RenderFinding => ({
  kind: "misplaced_piece",
  severity,
  text,
  fix: `Fix: ${text}`,
});

const MAJOR: RenderCheck = {
  verdict: "major",
  findings: [
    finding("Der Veloursjacke Malbano hängt am falschen Möbel.", "major"),
    finding("Eine Kante ist doppelt.", "minor"),
  ],
};
const MINOR: RenderCheck = {
  verdict: "minor",
  findings: [finding("Eine Kante ist doppelt.", "minor")],
};
const CLEAN: RenderCheck = { verdict: "ok", findings: [] };

const button = (name: string): HTMLElement =>
  inSidebar().getByRole("button", { name });

const versionButtons = (): HTMLElement[] =>
  within(inSidebar().getByRole("list", { name: "Versionen" })).getAllByRole(
    "button",
  );

describe("the check block in step 3", () => {
  it("is shown only while a version is shown", async () => {
    await mountStep3();
    expect(
      inSidebar().queryByRole("button", { name: CHECK_BUTTON }),
    ).toBeNull();
    expect(inSidebar().queryByText("Render wird geprüft …")).toBeNull();
  });

  it("offers «Render prüfen» for a version without a check, and checks it on a click", async () => {
    const user = userEvent.setup();
    const { world, store } = await mountStep3(
      { checkRender: () => Promise.resolve({ ok: true, value: CLEAN }) },
      ["v1"],
    );
    await user.click(button(CHECK_BUTTON));
    expect(
      await inSidebar().findByText(
        "Geprüft: Der Render entspricht dem Aufbau.",
      ),
    ).toBeTruthy();
    expect(world.api.checkCalls).toHaveLength(1);
    expect(store.getState().project.versions[0]?.check).toEqual(CLEAN);
    expect(
      inSidebar().queryByRole("button", { name: CHECK_BUTTON }),
    ).toBeNull();
  });

  it("says that the render is being checked, in a live region", async () => {
    const user = userEvent.setup();
    const pending = deferred<ApiResult<RenderCheck>>();
    await mountStep3({ checkRender: () => pending.promise }, ["v1"]);
    await user.click(button(CHECK_BUTTON));
    const line = await inSidebar().findByText("Render wird geprüft …");
    expect(line.closest("[role=status]")).not.toBeNull();
    expect(
      inSidebar().queryByRole("button", { name: CHECK_BUTTON }),
    ).toBeNull();
    expect(inSidebar().queryByRole("button", { name: CORRECT })).toBeNull();
  });

  it("checks a render that has just landed and shows the result without a click", async () => {
    const user = userEvent.setup();
    await mountStep3({
      checkRender: () => Promise.resolve({ ok: true, value: MINOR }),
    });
    await user.click(button("Rendern"));
    expect(
      await inSidebar().findByText("Abweichungen vom Aufbau"),
    ).toBeTruthy();
    expect(inSidebar().getByText("Eine Kante ist doppelt.")).toBeTruthy();
  });

  it("lists the findings, marks a major one «grob», and offers the corrected render as the primary button", async () => {
    await mountStep3(
      { checkRender: () => Promise.resolve({ ok: true, value: MAJOR }) },
      ["v1"],
      {},
      { v1: { check: MAJOR } },
    );
    expect(inSidebar().getByText("Abweichungen vom Aufbau")).toBeTruthy();
    const major = inSidebar()
      .getByText("Der Veloursjacke Malbano hängt am falschen Möbel.")
      .closest("li") as HTMLElement;
    const minor = inSidebar()
      .getByText("Eine Kante ist doppelt.")
      .closest("li") as HTMLElement;
    expect(within(major).getByText("grob")).toBeTruthy();
    expect(within(minor).queryByText("grob")).toBeNull();
    expect(button(CORRECT).className).toContain("bg-accent");
    expect(button("Rendern").className).toContain("border-line-strong");
    expect(
      inSidebar().getByText(
        "Die Abweichungen gehen als Hinweise an den Bilddienst. Das Ergebnis kommt als neue Version dazu.",
      ),
    ).toBeTruthy();
    expect(
      inSidebar().queryByRole("button", { name: CHECK_BUTTON }),
    ).toBeNull();
    // The result is announced: the heading and the lines sit in a live region.
    expect(
      inSidebar().getByText("Eine Kante ist doppelt.").closest("[role=status]"),
    ).not.toBeNull();
  });

  it("offers the corrected render as the secondary button when the verdict is minor", async () => {
    await mountStep3({}, ["v1"], {}, { v1: { check: MINOR } });
    expect(button(CORRECT).className).not.toContain("bg-accent");
    expect(button("Rendern").className).toContain("bg-accent");
  });

  it("says that a clean render matches the plan, and offers no corrected render", async () => {
    await mountStep3({}, ["v1"], {}, { v1: { check: CLEAN } });
    expect(
      inSidebar().getByText("Geprüft: Der Render entspricht dem Aufbau."),
    ).toBeTruthy();
    expect(inSidebar().queryByRole("button", { name: CORRECT })).toBeNull();
    expect(button("Rendern").className).toContain("bg-accent");
    expect(
      inSidebar().queryByRole("button", { name: CHECK_BUTTON }),
    ).toBeNull();
  });

  it("keeps «Rendern» gold before the first version", async () => {
    await mountStep3();
    expect(button("Rendern").className).toContain("bg-accent");
  });

  it("says that the check failed, why, and offers «Render prüfen» again", async () => {
    const user = userEvent.setup();
    let calls = 0;
    await mountStep3(
      {
        checkRender: () => {
          calls += 1;
          return Promise.resolve(
            calls === 1
              ? { ok: false, code: "rate_limited" }
              : { ok: true, value: CLEAN },
          );
        },
      },
      ["v1"],
    );
    await user.click(button(CHECK_BUTTON));
    expect(
      await inSidebar().findByText("Die Prüfung hat nicht geklappt."),
    ).toBeTruthy();
    expect(
      inSidebar().getByText(
        "Zu viele Prüfungen. Bitte später nochmal versuchen.",
      ),
    ).toBeTruthy();
    await user.click(button(CHECK_BUTTON));
    expect(
      await inSidebar().findByText(
        "Geprüft: Der Render entspricht dem Aufbau.",
      ),
    ).toBeTruthy();
    expect(
      inSidebar().queryByText("Die Prüfung hat nicht geklappt."),
    ).toBeNull();
  });

  it("says nothing of a failure that belongs to another version", async () => {
    const user = userEvent.setup();
    await mountStep3(
      {
        checkRender: () => Promise.resolve({ ok: false, code: "model_failed" }),
      },
      ["v1", "v2"],
    );
    await user.click(button(CHECK_BUTTON));
    await inSidebar().findByText("Die Prüfung hat nicht geklappt.");
    await user.click(versionButtons()[1] as HTMLElement);
    expect(
      inSidebar().queryByText("Die Prüfung hat nicht geklappt."),
    ).toBeNull();
    expect(button(CHECK_BUTTON)).toBeTruthy();
  });

  it("disables the corrected render while a render runs", async () => {
    const user = userEvent.setup();
    const pending = deferred<ApiResult<Blob>>();
    await mountStep3(
      { render: () => pending.promise },
      ["v1"],
      {},
      {
        v1: { check: MAJOR },
      },
    );
    expect((button(CORRECT) as HTMLButtonElement).disabled).toBe(false);
    await user.click(button(CORRECT));
    await inSidebar().findByText("Rendere …");
    expect((button(CORRECT) as HTMLButtonElement).disabled).toBe(true);
    pending.resolve({ ok: true, value: pngBlob("late") });
  });

  it("renders again with the corrections and lists the result as a corrected version", async () => {
    const user = userEvent.setup();
    const { world, store } = await mountStep3(
      { checkRender: () => Promise.resolve({ ok: true, value: CLEAN }) },
      ["v1"],
      {},
      { v1: { check: MAJOR } },
    );
    await user.click(button(CORRECT));
    await waitFor(() => {
      expect(versionButtons()).toHaveLength(2);
    });
    expect(world.api.renderCalls[0]?.corrections).toEqual([
      "Fix: Der Veloursjacke Malbano hängt am falschen Möbel.",
      "Fix: Eine Kante ist doppelt.",
    ]);
    expect(store.getState().project.versions[0]?.corrected).toBe(true);
    expect(versionButtons()[0]?.textContent).toContain("korrigiert");
    expect(versionButtons()[1]?.textContent).not.toContain("korrigiert");
    // The new version is shown and is checked like any other.
    expect(
      await inSidebar().findByText(
        "Geprüft: Der Render entspricht dem Aufbau.",
      ),
    ).toBeTruthy();
  });
});

describe("the marks in the list of versions", () => {
  it("says «geprüft», «1 Abweichung» and «n Abweichungen» once there is a check, and «korrigiert»", async () => {
    await mountStep3(
      {},
      ["clean", "one", "two", "plain"],
      {},
      {
        clean: { check: CLEAN },
        one: { check: MINOR, corrected: true },
        two: { check: MAJOR },
      },
    );
    const texts = versionButtons().map((element) => element.textContent);
    expect(texts[0]).toContain("geprüft");
    expect(texts[0]).not.toContain("Abweichung");
    expect(texts[1]).toContain("1 Abweichung · korrigiert");
    expect(texts[2]).toContain("2 Abweichungen");
    expect(texts[2]).not.toContain("korrigiert");
    expect(texts[3]).not.toContain("geprüft");
    expect(texts[3]).not.toContain("Abweichung");
    expect(texts[3]).not.toContain("korrigiert");
  });
});
