# Models

## Segmentation

The API outlines detected furniture with MobileSAM (box prompt in, mask out), run on the CPU
through `onnxruntime-node`.

| File                            | Bytes      | sha256                                                             |
| ------------------------------- | ---------- | ------------------------------------------------------------------ |
| `mobile_sam_image_encoder.onnx` | 28,157,093 | `580f5fb648ea1062c0aabc26217aed56921985f03f0cbbd852bba81d760cc749` |
| `sam_mask_decoder_multi.onnx`   | 16,496,559 | `8976b90a87ba50a6a72217a5ff994f7d25ce16f2229fcc1ed259e1294c622ffe` |

- Source: `huggingface.co/Acly/MobileSAM` (ONNX export of MobileSAM, `ChaoningZhang/MobileSAM`).
  Licence: MIT, as stated in that repository's README.
- Check after a download: `sha256sum apps/api/models/*.onnx`.
- Encoder input `input_image`: float32 `[h, w, 3]`, RGB 0..255, longer side 1024. Output
  `image_embeddings` `[1, 256, 64, 64]`.
- Decoder inputs: `image_embeddings`, `point_coords [1, 2, 2]` (box corners in the 1024-scaled
  space), `point_labels [1, 2]` = `[2, 3]`, `mask_input [1, 1, 256, 256]` zeros, `has_mask_input [1]`
  = 0, `orig_im_size [2]` = `[h, w]` of the wanted mask. Outputs `masks [1, 4, h, w]` (logits,
  object where > 0) and `iou_predictions [1, 4]`.
- Without both files the API still starts; detect then answers without outlines.

## Depth

The API measures whether a detected fixture stands against the wall or in front of it, from a
depth map of the working photo (Depth Anything V2 Small, int8), run on the CPU through
`onnxruntime-node`.

| File                                | Bytes      | sha256                                                             |
| ----------------------------------- | ---------- | ------------------------------------------------------------------ |
| `depth_anything_v2_small_int8.onnx` | 27,258,801 | `fcf51f1b230362b28690bb9d1809bf0431f29cad20534e3f589bd7285547f20d` |

- Source: `huggingface.co/onnx-community/depth-anything-v2-small`, revision
  `4472b7362082ad9968fee890ca0f1e5aca36b93d`, original path `onnx/model_quantized.onnx`.
  Licence: Apache-2.0, as stated on the model cards of `onnx-community/depth-anything-v2-small` and
  `depth-anything/Depth-Anything-V2-Small`. Only the Small variant is licensed this way; any other
  variant needs its own licence read first.
- Input `pixel_values`: float32 `[1, 3, h, w]`; the photo is rotated by its EXIF orientation, flattened on
  white (alpha dropped) and resized with sharp's cubic kernel, then RGB / 255 minus the ImageNet
  mean `[0.485, 0.456, 0.406]`, divided by the std `[0.229, 0.224, 0.225]`; the short side is 518 and
  both sides are multiples of 14 (the long side is capped at 1036, so a very elongated photo
  stays small). Output `predicted_depth` `[1, h, w]`, larger = nearer.
- Without the file the API still starts; detect then answers without depth.
