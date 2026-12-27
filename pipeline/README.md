# pipeline: offline asset and spike tooling

Standalone pnpm project, outside the root workspace and with its own lockfile. Its native
dependencies (sharp, gltf-transform) and the bench's path-tracer stack never enter the app's
install, CI or Docker build. The spec calls this `pipeline/` (design spec section 8); it carries
spike 1 (render comparison) and spike 2 (image to 3D), see section 12 of the spec.

## Setup

Run everything from `pipeline/`. Needs Node 22.18 or newer (built-in type stripping runs the `.ts`
scripts directly; `engines` says `>=22`, the dev machine has 26), pnpm, and Blender 5.x for the reference render.

```sh
cd pipeline
pnpm install
```

The pnpm store is repo-local (`.pnpm-store`, set in `pnpm-workspace.yaml`). Inside a sandbox that
cannot write to `/run/user`, prefix every pnpm call with
`XDG_RUNTIME_DIR=/tmp/<some-dir>` (create the directory first).

## Scripts

| Script               | What it does                                                                                                                                                                                         |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm typecheck`     | `tsc` for the Node scripts and, with its own DOM config, for the viewer                                                                                                                              |
| `pnpm test`          | Vitest, all in-process                                                                                                                                                                               |
| `pnpm normalize`     | `--in <glb> --out <glb> --category <cat> [--rotate x,y,z] [--id <id>]`: rotate (degrees, input is Y-up), scale to the category length, hook point at the origin, simplify, textures, fabric material |
| `pnpm check`         | `<glb...> [--category <cat>] [--json <report>]`: verifies the asset budget, exits 1 on any violation                                                                                                 |
| `pnpm thumbnail`     | `<image> --out <webp>`: 256x320 WebP on a transparent background                                                                                                                                     |
| `pnpm make:fixtures` | Writes three normalised synthetic garments plus `index.json` and `report.json` to `viewer/public/models/`                                                                                            |
| `pnpm models:index`  | Writes `viewer/public/models/index.json` from the GLBs in that folder                                                                                                                                |
| `pnpm fetch:hdri`    | Downloads the CC0 HDRI (1k and 2k) to `viewer/public/hdri/` (https, Poly Haven hosts only, with a timeout; written as `.part` and renamed after the MD5 matches)                                     |
| `pnpm viewer`        | Vite dev server: `/preview.html` (asset review) and `/bench.html` (spike 1 bench)                                                                                                                    |
| `pnpm viewer:build`  | Production build of both pages into `viewer/dist/`                                                                                                                                                   |

Categories are exactly `outerwear`, `knit`, `top`, `trousers`, `dress`. The asset budget:

| Check        | Limit                                                                                             |
| ------------ | ------------------------------------------------------------------------------------------------- |
| Triangles    | at most 30,000 per garment                                                                        |
| Textures     | at most 2048 px, WebP                                                                             |
| Bounding box | top at y = 0 and centred in x and z, each within 1 cm (the origin is the hook point)              |
| Height       | within 10 % of the category length: outerwear 100 cm, knit 68, top 72, trousers 105, dress 115 cm |
| Material     | every material has `KHR_materials_sheen`                                                          |

`normalize` stores `{ id, category }` in the GLB's root extras, so `check` and `models:index` need
no `--category` for normalised files. It overrides every material to roughness 0.9, metalness 0,
opaque, drops the metal/rough, occlusion and emissive textures and every material extension
except sheen (transmission, clearcoat, specular, volume, iridescence, ior, unlit, ...), and adds
`KHR_materials_sheen` (colour = average colour of the base-colour texture, if any, x base colour
factor x 0.5, roughness 0.8; see "Sheen colour" below). Both three.js and Blender's importer read
that extension, so the two renderers of spike 1 start from the same material definition.

What `normalize` and `check` do with unusual input:

- Draco-compressed GLBs are read (decode only) and written uncompressed.
- Only the default scene is kept (else the first one). Points and lines are dropped before the
  model is scaled, so bounds and triangle counts consider triangles only.
- A triangle primitive without a material gets a fabric material. `check` tells that apart from
  a missing sheen ("primitive(s) without material", "no materials").
- A model without any triangle fails `check` with "no geometry" (bbox zeros, so `report.json`
  stays valid), and `normalize` refuses it.
- `check` reports a corrupt or unreadable file, or a texture whose size cannot be read, as a
  violation of that file instead of aborting the batch. `models:index` skips an unreadable GLB with
  a message on stderr.
- `--rotate` takes a leading negative value (`--rotate -90,0,0`); empty segments such as `90,,0`
  are rejected.
- `thumbnail` applies the image's EXIF orientation before fitting it.

## Spike 2: image to 3D

1. Create or collect a product image and cut it out (neutral background removed).
2. Run Higgsfield `generate_3d` on the cut-out and save the GLB under `work/` (git-ignored).
3. Normalise it. Add `--rotate` if the model does not hang with the hook up (try `90,0,0`, `-90,0,0`
   or `0,0,180`):
   ```sh
   pnpm normalize --in work/jacket.glb --out viewer/public/models/jacket.glb --category outerwear --id jacket
   ```
4. Check the whole folder and write the report the preview page reads:
   ```sh
   pnpm check viewer/public/models/*.glb --json viewer/public/models/report.json
   pnpm models:index
   ```
5. `pnpm viewer`, open `/preview.html`: every model hangs on a procedural hanger and rail stub. Orbit
   to judge it. Decision rule from the spec: the models look credible on a hanger, or all hanging
   items use templates.
6. For the sidebar: `pnpm thumbnail work/jacket-cutout.png --out out/jacket.webp`.

`pnpm make:fixtures` provides three synthetic garments, so both pages work before any real model
exists. They are stand-ins for the pipeline, not realistic garments.

## Spike 1: render comparison

The scene is `scene/spike1.json`, shared by Blender and the browser: camera, floor and back wall,
a rail, three garments, one spot, the HDRI and the render settings. Positions are metres, Y up (the
three.js frame); the Blender script converts them. Paths are relative to `viewer/public`.

1. `pnpm fetch:hdri` and `pnpm make:fixtures` (or put your own normalised models there and list them
   in `scene/spike1.json`).
2. Blender reference, on the laptop:
   ```sh
   blender -b --factory-startup --python-exit-code 1 -P blender/spike1.py -- \
     --scene scene/spike1.json --out out/spike1-cycles.png \
     [--samples N] [--res 1280x720] [--device auto|cpu|gpu]
   ```
   `--samples` and `--res` default to the scene's `render.sampleTarget` and `render.resolution`;
   values below 1 are rejected. Blender prints one JSON line (the one that starts with `{`):
   `render_seconds`, `warmup_seconds`, the device actually used, the Blender version, samples and
   resolution. Missing files and render errors end with a message on stderr and exit code 1
   (`--python-exit-code 1` makes Blender pass that on).
   - Adaptive sampling is off, so the sample count is fixed like the browser's.
   - A throwaway 1-sample render on the same device runs first (kernel compile) and is reported as
     `warmup_seconds`; `render_seconds` covers the real render only. It includes the denoise, which
     the browser photo does not have.
   - With `--device auto`, a failing GPU render is retried once on the CPU (the JSON then names the
     CPU and carries a `gpu_fallback` reason).
   - A quick check of the script itself: `--samples 4 --res 320x180`.
3. Copy `out/spike1-cycles.png` to `viewer/public/reference/spike1-cycles.png`; the bench shows it
   next to the browser result.
4. `pnpm viewer`, open `/bench.html` on the laptop:
   - The readout is a rolling 2 s fps average. For the 1080p measurement choose "1920x1080" under
     Live view (one canvas pixel per CSS pixel).
   - "Render photo" path-traces from the camera of `scene.camera` (not wherever the orbit controls
     are) at the chosen resolution and stops at the time budget (20 s) or the sample target (256),
     whichever comes first. The first sample compiles shaders and is timed apart as warm-up; the
     reported seconds start after it. Every frame renders whole samples for about 12 ms, with a
     GPU sync after each, so the figures are GPU time. Resizing the window during a render fails
     it with a message (render again). The result records the multiplier, spot, sheen, soft-shadow
     and HDRI state, and the PNG file name carries the multiplier.
   - The Spot and Sheen checkboxes show whether the path tracer honours them (compare with the live
     view and with Blender).
   - The spot intensity is `powerW / (4 pi) x multiplier` in candela. Move the slider until the
     browser photo matches the Blender image and record the multiplier.
   - The Versions panel lists `REVISION`, the resolved package versions, the GPU and the path
     tracer settings (bounces, texture size, tiles, frame slice).

### Decisions recorded while building the bench

- **Versions** (resolved 2026-11-20, latest stable): three 0.187.0, @react-three/fiber 9.8.2,
  @react-three/drei 10.7.9, @react-three/postprocessing 3.2.2, postprocessing 6.39.6,
  three-gpu-pathtracer 0.0.28, three-mesh-bvh 0.9.18, xatlas-web 0.1.0, react 19.3.1, vite 8.3.8.
  This is the web app's baseline. `pnpm-lock.yaml` has the exact set.
- **Path-tracer wrapper:** `@react-three/gpu-pathtracer` 0.3.2 depends on exactly
  `three-gpu-pathtracer` 0.0.23 (`^0.0.23` pins one 0.0.x), so installing it would put a second,
  older copy next to the 0.0.28 of the stack (which requires three 0.187 or newer). Whether 0.0.23
  works with three 0.187 was not tested. The stack is not downgraded; the bench drives
  `WebGLPathTracer` directly from an R3F component (`viewer/src/bench/PhotoRenderer.tsx`) and the
  wrapper is not installed.
- **TypeScript:** `tsconfig.json` keeps the shared options (`nodenext`). The viewer's
  `viewer/tsconfig.json` overrides to `module: esnext` and `moduleResolution: bundler`, because
  `@react-three/postprocessing`'s type declarations re-export extensionless paths, which `nodenext`
  cannot resolve. Wave 2's web app will need the same.
- **Shadows:** three r187 removed `PCFSoftShadowMap`; R3F's `shadows` falls back to `PCFShadowMap`
  (console warning) and the softness comes from drei's `SoftShadows`.
- **Sheen colour:** the plan's formula (base colour factor x 0.5) gave textured garments a grey
  sheen, since their factor is white. The user changed it: sheen colour = average colour of the
  base-colour texture (1 when there is none) x base colour factor x 0.5, so an untextured material
  still gets factor x 0.5. The average comes from sharp's per-channel means of the stored sRGB
  values, converted to linear (a mean of encoded values, so a high-contrast texture is not averaged
  in linear light). An image sharp cannot decode (KTX2) counts as having no texture.
- **Deprecation:** three-gpu-pathtracer 0.0.28 marks `WebGLPathTracer` as deprecated in favour of
  `WebGPUPathTracer`. It still works and logs a warning. The spike measures the WebGL one because
  that is what the spec names; the WebGPU one is a follow-up if the result is borderline.
- **Light and material:** `PhysicalSpotLight` (a `SpotLight` with a radius) gives the path tracer a
  soft-edged spot. `spot.angleDeg` in the JSON is the half-angle (three.js); Blender's `spot_size`
  is twice that. `spot.penumbra` is three.js's penumbra: full intensity inside
  `angleDeg x (1 - penumbra)` (the inner cone), a smoothstep in cos(angle) out to `angleDeg`. It is
  not Blender's `spot_blend`, which puts the end of the full intensity at
  `acos(cos(half) + blend x (1 - cos(half)))`. The Blender script therefore sets
  `spot_blend = (cos(inner) - cos(half)) / (1 - cos(half))`, so both smoothsteps start at the same
  angle (`blenderSpotBlend` in `src/schemas/scene.ts` has the formula and a unit test).
- **Path tracer:** one `WebGLPathTracer` for the page lifetime (each photo calls `setScene`, which
  resets it), 1 x 1 tiles (the default 3 x 3 would make one `renderSample()` a ninth of a sample),
  a 2048 x 2048 texture array (the default is 1024) and 5 bounces. It is freed when the page goes
  away, including the private textures that `dispose()` leaves behind.
- **Environment:** the Blender world uses the HDRI with Blender's default equirectangular mapping,
  which agrees with three.js (probe image, four view directions: u = 0.5 at +X and 0.75 at +Z in the
  three.js frame). No rotation is applied.
- **Photo tone mapping:** the live view tone-maps with AgX in post-processing; the photo sets the
  renderer's AgX tone mapping itself and restores the live settings afterwards.

### HDRI

`photo_studio_loft_hall` ("Photo Studio Loft Hall") by Sergej Majboroda, from
[Poly Haven](https://polyhaven.com/a/photo_studio_loft_hall), CC0 (public domain). `pnpm fetch:hdri`
downloads the 1k (about 1.6 MB) and 2k (about 6.4 MB) `.hdr` files and verifies the MD5 from
Poly Haven's API.

## Measurements

Fill this in per laptop.

| Measurement                   | Result |
| ----------------------------- | ------ |
| Live fps at 1080p             |        |
| Seconds per 720p photo        |        |
| Versions (three, R3F, tracer) |        |
| Spot and area light support   |        |
| Sheen visible                 |        |
| Multiplier used               |        |
| Verdict                       |        |

Notes for the measurement:

- Blender's time includes the denoise and the browser's does not. The browser spends the first
  sample on the shader compile (the warm-up in its caption); Blender's `warmup_seconds` is its
  own throwaway render.
  Compare the steady-state figures.
- Three's AgX and Blender's AgX (look: None) differ slightly in contrast and saturation, so a small
  difference in tone is expected even with equal light.
- The `powerW / (4 pi) x multiplier` conversion may be off from Cycles by a factor of pi. That is
  an unverified hypothesis; a "matched" multiplier near 0.32 (1 / pi) would be consistent with it.
  The formula is deliberately unchanged, so record the multiplier you find.

Go and no-go rules are in section 12 of the spec: the user decides after seeing both spike results.
