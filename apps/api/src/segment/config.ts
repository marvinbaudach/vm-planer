/** The model files, relative to the models directory. */
export const ENCODER_FILE = "mobile_sam_image_encoder.onnx";
export const DECODER_FILE = "sam_mask_decoder_multi.onnx";

/** The encoder takes the frame crop with its longer side at exactly this many pixels. */
export const ENCODER_SIDE = 1024;
/** The masks come back with their longer side at this many pixels. */
export const MASK_SIDE = 512;
/** The decoder picks among this many masks per box. */
export const MASK_CANDIDATES = 4;

/** ONNX Runtime threads per session. */
export const INTRA_OP_THREADS = 2;
/** A segmentation step that would wait behind more than this many others is skipped. */
export const MAX_WAITING_STEPS = 2;
/** The whole outline step of one request, from the moment its boxes are known. */
export const OUTLINE_BUDGET_MS = 6000;
