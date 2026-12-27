import type { ThreeElement } from "@react-three/fiber";
import type { PhysicalSpotLight } from "three-gpu-pathtracer";

declare global {
  /** Resolved package versions, injected by `vite.config.ts`. */
  const __PACKAGE_VERSIONS__: Readonly<Record<string, string>>;
}

declare module "@react-three/fiber" {
  interface ThreeElements {
    physicalSpotLight: ThreeElement<typeof PhysicalSpotLight>;
  }
}
