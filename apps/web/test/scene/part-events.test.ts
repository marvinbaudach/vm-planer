import { createEvents } from "@react-three/fiber";
import {
  BoxGeometry,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  Raycaster,
  Scene,
  Vector2,
} from "three";
import { describe, expect, it, vi } from "vitest";
import { blockingHandlers } from "../../src/scene/fixtures/part-events.ts";
import { CLICK_MAX_DELTA_PX } from "../../src/scene/selection.ts";

function clickEvent(delta: number) {
  return {
    stopPropagation: vi.fn(),
    delta,
    nativeEvent: new MouseEvent("click"),
  };
}

describe("blocking fixture part: click", () => {
  it("stops the click and clears the selection like a click on empty space", () => {
    const clear = vi.fn();
    const event = clickEvent(0);
    blockingHandlers(clear).onClick(event);
    expect(event.stopPropagation).toHaveBeenCalledOnce();
    expect(clear).toHaveBeenCalledExactlyOnceWith(event.nativeEvent);
  });

  it("blocks an orbit drag too but leaves the selection alone", () => {
    const clear = vi.fn();
    const event = clickEvent(CLICK_MAX_DELTA_PX + 1);
    blockingHandlers(clear).onClick(event);
    expect(event.stopPropagation).toHaveBeenCalledOnce();
    expect(clear).not.toHaveBeenCalled();
  });

  it("still blocks when the canvas has no miss handler", () => {
    const event = clickEvent(0);
    expect(() => {
      blockingHandlers(undefined).onClick(event);
    }).not.toThrow();
    expect(event.stopPropagation).toHaveBeenCalledOnce();
  });

  it("only stops a double click and a hover, and clears nothing", () => {
    const clear = vi.fn();
    const handlers = blockingHandlers(clear);
    const double = clickEvent(0);
    const over = clickEvent(0);
    handlers.onDoubleClick(double);
    handlers.onPointerOver(over);
    expect(double.stopPropagation).toHaveBeenCalledOnce();
    expect(over.stopPropagation).toHaveBeenCalledOnce();
    expect(clear).not.toHaveBeenCalled();
  });
});

/**
 * Drives r3f's real pointer pipeline with two meshes on one ray, without a
 * Canvas: a wide garment behind and a narrow fixture part in front of it.
 */
describe("blocking fixture part: hover", () => {
  type Store = Parameters<typeof createEvents>[0];

  function scene(log: string[]) {
    const camera = new PerspectiveCamera(50, 1, 0.1, 100);
    camera.position.set(0, 0, 5);
    camera.updateMatrixWorld();
    const garment = new Mesh(
      new BoxGeometry(8, 1, 0.2),
      new MeshBasicMaterial(),
    );
    const part = new Mesh(new BoxGeometry(2, 1, 0.2), new MeshBasicMaterial());
    part.position.z = 2;
    new Scene().add(garment, part);
    part.updateMatrixWorld(true);
    garment.updateMatrixWorld(true);
    const state = {
      camera,
      raycaster: new Raycaster(),
      pointer: new Vector2(),
      previousRoot: undefined,
      events: {
        enabled: true,
        priority: 0,
        compute: (
          event: { x: number },
          s: {
            pointer: Vector2;
            raycaster: Raycaster;
            camera: PerspectiveCamera;
          },
        ) => {
          s.pointer.set(event.x, 0);
          s.raycaster.setFromCamera(s.pointer, s.camera);
        },
      },
      internal: {
        interaction: [garment, part],
        hovered: new Map(),
        capturedMap: new Map(),
        lastEvent: { current: null },
        initialHits: [],
        initialClick: [0, 0],
      },
    };
    const store = { getState: () => state } as unknown as Store;
    // What Selectable puts on its group.
    Object.assign(garment, {
      __r3f: {
        eventCount: 1,
        root: store,
        handlers: {
          onPointerOver: (e: { stopPropagation: () => void }) => {
            e.stopPropagation();
            log.push("garment over");
          },
          onPointerOut: () => log.push("garment out"),
        },
      },
    });
    Object.assign(part, {
      __r3f: {
        eventCount: 1,
        root: store,
        handlers: { onPointerOver: blockingHandlers(undefined).onPointerOver },
      },
    });
    const handle = createEvents(store).handlePointer("onPointerMove");
    return (at: { x: number }): void => {
      handle(at as unknown as Parameters<typeof handle>[0]);
    };
  }

  // NDC x: 0.9 lies on the garment only, 0 on the part in front of it.
  const ON_GARMENT = { x: 0.9 };
  const ON_PART = { x: 0 };

  it("drops the hover of a garment when a fixture part moves in front of it", () => {
    const log: string[] = [];
    const move = scene(log);
    move(ON_GARMENT);
    move(ON_PART);
    expect(log).toEqual(["garment over", "garment out"]);
  });

  it("never hovers a garment that is hidden behind a part", () => {
    const log: string[] = [];
    const move = scene(log);
    move(ON_PART);
    move(ON_PART);
    expect(log).toEqual([]);
  });

  it("hovers the garment again once the pointer leaves the part", () => {
    const log: string[] = [];
    const move = scene(log);
    move(ON_PART);
    move(ON_GARMENT);
    expect(log).toEqual(["garment over"]);
  });
});
