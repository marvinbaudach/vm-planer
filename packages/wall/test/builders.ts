import type { Fixture, Placement, Project } from "../src/index.ts";

export function emptyRail(overrides: Partial<Fixture> = {}): Fixture {
  return {
    id: "rail-1",
    type: "rail",
    origin: "added",
    x: 0.1,
    width: 0.3,
    depth: "wall",
    columns: 4,
    rows: 1,
    slots: [null, null, null, null],
    ...overrides,
  };
}

/** A hanging piece hangs in threes (a section never holds one), every other display holds one. */
export function placement(overrides: Partial<Placement> = {}): Placement {
  const display = overrides.display ?? "hanging_front";
  return {
    productId: "maxmara-icon-coat",
    display,
    quantity: display.startsWith("hanging") ? 3 : 1,
    ...overrides,
  };
}

export function emptyProject(overrides: Partial<Project> = {}): Project {
  return {
    id: "project-1",
    photoUrl: null,
    region: null,
    detected: [],
    clearedPhotoUrl: null,
    removeUnlisted: false,
    fixtures: [],
    light: { kelvin: 3500, intensity: 80 },
    versions: [],
    collectionId: "maxmara",
    ...overrides,
  };
}

/** Freezes a value and everything reachable from it, so a mutating rule throws. */
export function deepFreeze<T>(value: T): T {
  if (typeof value === "object" && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) {
      deepFreeze(child);
    }
  }
  return value;
}
