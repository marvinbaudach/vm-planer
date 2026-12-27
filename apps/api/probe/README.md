# Render probe (stage 0)

A command-line script, no UI. For one test case it clears a marked wall region of a shop photo and
then renders a hand-drawn fixture sketch plus product photos into the cleared region, once per
candidate model. All images and a report land in one folder, so a person can compare the models by
eye. It decides whether the product holds up at all.

The Higgsfield client (`src/higgsfield/`) and the image helpers (`src/image/`) are written to be
reused by API routes later; only `scripts/render-probe.ts` is probe-specific.

## Set up

1. Put the credential into `apps/api/.env` (copy `.env.example`): `HF_API_KEY=...`. It is sent
   verbatim as `Authorization: Key <value>`. Without it the script exits with code 2 before doing
   anything.
2. Make a case folder under `apps/api/probe/cases/<name>/` and copy
   `cases/example/case.json` into it. Everything in a case folder except `case.json` is gitignored
   (rights; this covers any file name or extension, `out/` included), so only `case.json` is ever
   committed.
3. Supply the images yourself. The example case names `photo.jpg`, `sketch.png` and
   `product-1.png`, `product-2.png`, ... but those files are not in the repo: add your own under
   exactly those names, or change the names in your copy of `case.json`.

## A case folder

| File           | What                                                                                                                                         |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `case.json`    | Everything below, validated on start                                                                                                         |
| the photo      | The shop photo (`photo`)                                                                                                                     |
| the sketch     | Transparent PNG, drawn over the region only, without margin, in the same aspect ratio as the region (`sketch`). Give each fixture its number |
| product photos | One per product, on a neutral background or cut out (`products[].image`), at most 6                                                          |

Images must be jpeg, png or webp (avif, heic, tiff and gif are refused) and at most 40 megapixels.
File names in `case.json` (`photo`, `sketch`, `products[].image`) must be relative to the case
folder: no absolute paths, no `..`, and no symlink that leads out of the folder. Every file the
case names is read and checked before the first paid call, so a typo costs nothing.

`case.json` fields:

- `region`: `x`, `y`, `width`, `height` as fractions 0..1 of the photo. `regionWidthMeters` is optional.
- `keptFixtures`: plain-language descriptions of the fixtures that stay (empty) when clearing. Empty
  list: clear everything. Each at most 200 characters, no line breaks.
- `fixtures`: `number` (matches the number drawn in the sketch), `type` (`rail`, `mannequin`,
  `table`, `shelf`, `cabinet`), `xPercent` and `widthPercent` of the region width, `depth` (`wall` or
  `front`), `origin` (`detected` = already in the photo, `added` = new).
- `placements`: `fixture` (a fixture number), `productIndex` (zero-based index into `products`),
  `display` (`hanging_front`, `hanging_side`, `folded_single`, `folded_stack`, `flat`, `worn`),
  `quantity` (1..6).
- `products`: `name` (at most 80 characters, no line breaks or double quotes: it goes into the
  prompt) and `image`.
- `light`: `kelvin` (2700..6500), `intensity` (20..100).

`fixtures`, `placements` and `keptFixtures` take at most 20 entries each.

## Run

```
XDG_RUNTIME_DIR=/tmp/pnpm-rt-a pnpm --filter @vm-planner/api probe -- probe/cases/<name> [--models a,b] [--skip-clear]
```

(pnpm runs the script inside `apps/api`, so the case path is relative to that folder.)

- `--models a,b`: use exactly these models for both stages. Ids: `grok-imagine`, `qwen-edit`,
  `marketing-studio`. Default: clear with `qwen-edit` and `grok-imagine`; render with `grok-imagine`,
  `marketing-studio` and `qwen-edit` (the last only when the call has at most three references,
  otherwise it is reported as skipped).
- `--skip-clear`: skip clearing and use the original crop as image 1 (`cleared-crop.png` is then
  just that original crop). Use it for a photo that is already empty, or to save calls. The render
  prompt then says that the area may still hold merchandise, which is to be replaced.

Through `pnpm --filter` the shell sees exit code 1 for every failure (pnpm wraps it). Use
`pnpm --dir apps/api probe -- ...` or run `pnpm probe -- ...` inside `apps/api` to get the real code.

Exit codes: 0 at least one render saved, 1 nothing usable, 2 bad arguments, case, photo or key, 130
interrupted. Ctrl-C cancels every request that is still open, and aborts uploads, submissions,
polls and downloads in flight. A model that fails never stops the others. If a cancel itself
fails, the log names the request id: that job may still be running and billed. A second Ctrl-C
quits at once and logs the ids whose cancel had not answered yet, with the same warning. A submission cut off
by Ctrl-C or a timeout has no id to cancel; its record says so, and the Higgsfield dashboard shows
whether a job was started.

`HF_API_KEY` must be printable ASCII without spaces or line breaks (a stray newline is the usual
cause of an error at start). Do not put `Key ` in front of it.

`HF_BASE_URL` (optional) points the probe at another host, for example a local fake while
developing the script. It must be `https:`, except `localhost` and `127.0.0.1`. Leave it unset for
the real service. A local fake must still hand out a public `https:` upload address, because the
probe refuses uploads to local and private hosts.

Limits: each API request times out after 30 s (the upload to storage after 120 s), the wait for a
result after 180 s, followed by one last status request so that a job finishing at the deadline is
still collected. The upload goes only to a public host, like the download below, and does not
follow redirects. The result image is downloaded only over https, from a public host (no IP
address, `localhost`, `.local` or `.internal` name, and nothing that resolves to a private,
loopback, carrier-grade NAT, multicast or reserved address), without following redirects, as
`image/*`, at most 20 MB and within 60 s.
Error text from the service is cut to 200 characters, control characters replaced by spaces. Each run writes to a new
`out/<timestamp>-<random>/` folder.

Costs real money: each run is one upload per reference and one image call per model and stage.

## Output

`<case>/out/<timestamp>-<random>/` (gitignored):

| File                                           | What                                                                                                                                                             |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `crop-original.png`                            | The region with a 15 % margin, cut from the photo (see below for when it is grown further)                                                                       |
| `clear-raw-<model>.png`, `cleared-<model>.png` | Raw model output, and the full photo with it pasted back (soft 6 px edge; everything outside the crop is unchanged)                                              |
| `cleared-crop.png`                             | Image 1 of the render call: the raw output of the first successful clear model, scaled to the crop. Under `--skip-clear` it is the original crop                 |
| `sketch-overlay.png`                           | Image 2: the same with the sketch on top                                                                                                                         |
| `render-raw-<model>.png`, `render-<model>.png` | Raw render, and the full photo with it pasted back                                                                                                               |
| `prompt-clear.txt`, `prompt-render.txt`        | The exact prompts                                                                                                                                                |
| `report.json`                                  | Per call: model, request id, status, duration in ms, error, correlation id, output size, `aspectDeviation`, `aspectAdjusted`; overall: `cropRect`, `cropGrownTo` |

No model takes a mask, so the whole crop is regenerated and pasted back.

The shape of the result matters. `qwen-edit` only accepts ten fixed aspect-ratio labels and
rounds to the nearest. When it takes part in a run, the margin crop is grown (never shrunk, and
only while it still fits into the photo) to that label's ratio before it is cut; `cropGrownTo` in
the report names the label, and the prompt positions are computed for the crop actually sent. The
other models answer with `auto`, so they may return another ratio. When a result is more than 3 %
off the crop's shape, the paste-back does not stretch it: it crops the result to the centre, so
the content at its edges is missing. The run then prints a warning naming the model and the
deviation, and the record carries `"aspectAdjusted": true`. `aspectDeviation` is
|result ratio / crop ratio - 1|.

## Results

Fill in by hand after a run. Cost per image is in the Higgsfield catalogue, not in the API reply.

| Case | Stage  | Model            | Cost per image | Duration | Verdict |
| ---- | ------ | ---------------- | -------------- | -------- | ------- |
|      | clear  | qwen-edit        |                |          |         |
|      | clear  | grok-imagine     |                |          |         |
|      | render | grok-imagine     |                |          |         |
|      | render | marketing-studio |                |          |         |
|      | render | qwen-edit        |                |          |         |

Verdict: usable / usable with retouching / not usable, and what went wrong (product colours,
fixture positions, scale, light).
