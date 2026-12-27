import { Logger, NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import draco3d from "draco3dgltf";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";

/** The WASM decoder is expensive to instantiate and `createIO` runs on every read, so share one. */
let dracoDecoder: Promise<unknown> | null = null;

/**
 * A NodeIO with every glTF extension registered, so sheen, WebP, meshopt and Draco survive a
 * round trip. Draco is decode-only: input compressed with it is read, and written uncompressed.
 */
export async function createIO(): Promise<NodeIO> {
  dracoDecoder ??= draco3d.createDecoderModule();
  const [decoder] = await Promise.all([
    dracoDecoder,
    MeshoptDecoder.ready,
    MeshoptEncoder.ready,
  ]);
  return new NodeIO()
    .setLogger(new Logger(Logger.Verbosity.WARN))
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({
      "draco3d.decoder": decoder,
      "meshopt.decoder": MeshoptDecoder,
      "meshopt.encoder": MeshoptEncoder,
    });
}
