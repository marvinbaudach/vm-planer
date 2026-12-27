"""Spike 1 reference render: the scene from scene/spike1.json in Blender Cycles.

Run:
  blender -b --factory-startup --python-exit-code 1 -P pipeline/blender/spike1.py -- \
      --scene pipeline/scene/spike1.json --out pipeline/out/spike1-cycles.png \
      [--samples N] [--res 1280x720] [--device auto|cpu|gpu]

--samples and --res default to the scene's render.sampleTarget and render.resolution.

The scene JSON is in the three.js frame (metres, Y up). Blender is Z up, so every position
is converted with (x, y, z) -> (x, -z, y). Paths in the JSON are relative to viewer/public.
One stdout line is a JSON object (the line that starts with "{"): render_seconds (the real
render only, denoise included), warmup_seconds (a throwaway 1-sample render that compiles the
kernels first), the device actually used, the Blender version, samples, resolution and output.
Missing inputs and render errors end with a message on stderr and exit code 1.
"""

import argparse
import json
import math
import sys
import time
from pathlib import Path

import bpy
from mathutils import Vector

BRACKET_RADIUS_M = 0.008
BRACKET_INSET_M = 0.08
HANGER_WIRE_RADIUS_M = 0.0018
HANGER_SHOULDER_HALF_WIDTH_M = 0.15
HANGER_SHOULDER_DROP_M = 0.06
METAL_COLOR = "#c9ccd1"
MAX_BOUNCES = 5  # same depth as the bench's BOUNCES
GPU_BACKENDS = ("OPTIX", "CUDA", "HIP", "ONEAPI", "METAL")
RESOLUTIONS = {"720p": (1280, 720), "1080p": (1920, 1080)}  # same as RESOLUTIONS in src/schemas/scene.ts
WARMUP_SAMPLES = 1
WARMUP_RESOLUTION = (64, 36)


def positive_int(text):
    value = int(text)
    if value < 1:
        raise argparse.ArgumentTypeError(f"must be at least 1, got {value}")
    return value


def parse_resolution(text):
    try:
        width, height = (positive_int(part) for part in text.lower().split("x"))
    except (ValueError, argparse.ArgumentTypeError):
        raise argparse.ArgumentTypeError("must look like 1280x720, both sides at least 1")
    return width, height


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser(prog="spike1.py")
    parser.add_argument("--scene", required=True, type=Path)
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--samples", type=positive_int, default=None, help="default: render.sampleTarget of the scene")
    parser.add_argument("--res", type=parse_resolution, default=None, help="default: render.resolution of the scene")
    parser.add_argument("--device", choices=("auto", "cpu", "gpu"), default="auto")
    return parser.parse_args(argv)


def require_file(path, what):
    if not Path(path).is_file():
        raise SystemExit(f"missing {what}: {path}")


def load_scene(scene_path):
    """Reads the scene JSON and checks that every file it names exists, before Blender does any work."""
    require_file(scene_path, "scene file")
    scene_json = json.loads(scene_path.read_text())
    public_dir = scene_path.resolve().parent.parent / "viewer" / "public"
    for garment in scene_json["garments"]:
        require_file(public_dir / garment["url"], "GLB")
    require_file(public_dir / scene_json["hdri"]["file"], "HDRI")
    return scene_json, public_dir


def render_settings(args, scene_json):
    """Samples and resolution: the command line wins, the scene JSON supplies the rest."""
    render = scene_json["render"]
    samples = args.samples if args.samples is not None else render["sampleTarget"]
    width, height = args.res if args.res is not None else RESOLUTIONS[render["resolution"]]
    return samples, width, height


def to_blender(position):
    """three.js (x, y, z), Y up -> Blender (x, -z, y), Z up."""
    x, y, z = position
    return Vector((x, -z, y))


def srgb_hex_to_linear(hex_color):
    """'#rrggbb' -> linear RGBA, as Blender colour sockets expect."""
    channels = [int(hex_color[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    linear = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in channels]
    return (*linear, 1.0)


def make_material(name, hex_color, roughness, metallic=0.0):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    bsdf = material.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = srgb_hex_to_linear(hex_color)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    return material


def add_cylinder_between(start, end, radius, material, name):
    """A cylinder whose axis runs from `start` to `end` (Blender coordinates)."""
    direction = end - start
    bpy.ops.mesh.primitive_cylinder_add(
        radius=radius, depth=direction.length, location=(start + end) / 2, vertices=24
    )
    obj = bpy.context.active_object
    obj.name = name
    obj.rotation_euler = direction.to_track_quat("Z", "Y").to_euler()
    obj.data.materials.append(material)
    return obj


def add_plane(name, size, location, rotation, material):
    bpy.ops.mesh.primitive_plane_add(size=1, location=location, rotation=rotation)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = (size[0], size[1], 1)
    obj.data.materials.append(material)
    return obj


def build_room(scene_json):
    floor, wall = scene_json["floor"], scene_json["wall"]
    add_plane(
        "floor",
        (floor["widthM"], floor["depthM"]),
        (0, 0, 0),
        (0, 0, 0),
        make_material("floor", floor["color"], 0.8),
    )
    wall_y = -wall["z"]
    add_plane(
        "wall",
        (wall["widthM"], wall["heightM"]),
        (0, wall_y, wall["heightM"] / 2),
        (math.pi / 2, 0, 0),
        make_material("wall", wall["color"], 0.9),
    )


def build_rail(scene_json):
    rail, wall = scene_json["rail"], scene_json["wall"]
    metal = make_material("rail-metal", METAL_COLOR, 0.35, metallic=1.0)
    half = rail["lengthM"] / 2
    add_cylinder_between(
        to_blender((-half, rail["heightM"], rail["z"])),
        to_blender((half, rail["heightM"], rail["z"])),
        rail["radiusM"],
        metal,
        "rail",
    )
    for side, x in (("left", -(half - BRACKET_INSET_M)), ("right", half - BRACKET_INSET_M)):
        add_cylinder_between(
            to_blender((x, rail["heightM"], rail["z"])),
            to_blender((x, rail["heightM"], wall["z"])),
            BRACKET_RADIUS_M,
            metal,
            f"bracket-{side}",
        )


def build_hanger(hook_point, hook_rise, index):
    """Same wire hanger as the viewer's, origin at the hook point (Blender coordinates)."""
    wire = make_material("hanger-wire", "#2b2b2e", 0.4, metallic=0.8)
    up = Vector((0, 0, hook_rise))
    drop = Vector((0, 0, -HANGER_SHOULDER_DROP_M))
    for name, end in (
        ("hook", hook_point + up),
        ("shoulder-right", hook_point + Vector((HANGER_SHOULDER_HALF_WIDTH_M, 0, 0)) + drop),
        ("shoulder-left", hook_point + Vector((-HANGER_SHOULDER_HALF_WIDTH_M, 0, 0)) + drop),
    ):
        add_cylinder_between(hook_point, end, HANGER_WIRE_RADIUS_M, wire, f"hanger-{index}-{name}")


def import_garment(public_dir, garment, scene_json, index):
    """Imports one GLB (sheen included) under an empty placed at the garment's hook point."""
    rail = scene_json["rail"]
    hook_point = to_blender((garment["x"], rail["heightM"] - rail["hookRiseM"], rail["z"]))
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(public_dir / garment["url"]))
    imported = [obj for obj in bpy.data.objects if obj not in before]

    anchor = bpy.data.objects.new(f"garment-{index}", None)
    anchor.location = hook_point
    bpy.context.collection.objects.link(anchor)
    for obj in imported:
        if obj.parent is None:
            obj.parent = anchor
    build_hanger(hook_point, rail["hookRiseM"], index)


def spot_blend(angle_deg, penumbra):
    """Blender's spot_blend for a three.js penumbra, so both smoothsteps start at the same inner angle.

    three.js: full intensity inside half * (1 - penumbra). Blender: full intensity where
    cos(angle) >= cos(half) + blend * (1 - cos(half)). Same formula as blenderSpotBlend in
    src/schemas/scene.ts.
    """
    half = math.radians(angle_deg)
    inner = half * (1 - penumbra)
    return (math.cos(inner) - math.cos(half)) / (1 - math.cos(half))


def build_spot(spot):
    light_data = bpy.data.lights.new("spot", "SPOT")
    light_data.energy = spot["powerW"]
    light_data.spot_size = 2 * math.radians(spot["angleDeg"])  # JSON stores the half-angle
    light_data.spot_blend = spot_blend(spot["angleDeg"], spot["penumbra"])
    light_data.shadow_soft_size = spot["radiusM"]
    light_data.color = srgb_hex_to_linear(spot["color"])[:3]
    obj = bpy.data.objects.new("spot", light_data)
    obj.location = to_blender(spot["position"])
    direction = to_blender(spot["target"]) - obj.location
    obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    bpy.context.collection.objects.link(obj)


def build_world(public_dir, hdri):
    world = bpy.data.worlds.new("hdri")
    bpy.context.scene.world = world
    world.use_nodes = True
    nodes, links = world.node_tree.nodes, world.node_tree.links
    nodes.clear()
    # The default equirectangular mapping already matches three.js: u = 0.5 at +X and 0.75 at +Z
    # in the three.js frame (checked with a probe image, 2026-11-20), so no rotation is needed.
    environment = nodes.new("ShaderNodeTexEnvironment")
    environment.image = bpy.data.images.load(str(public_dir / hdri["file"]))
    background = nodes.new("ShaderNodeBackground")
    background.inputs["Strength"].default_value = hdri["intensity"]
    output = nodes.new("ShaderNodeOutputWorld")
    links.new(environment.outputs["Color"], background.inputs["Color"])
    links.new(background.outputs["Background"], output.inputs["Surface"])


def build_camera(camera):
    data = bpy.data.cameras.new("camera")
    data.sensor_fit = "VERTICAL"
    data.angle = math.radians(camera["fovDeg"])
    obj = bpy.data.objects.new("camera", data)
    obj.location = to_blender(camera["position"])
    direction = to_blender(camera["target"]) - obj.location
    obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    bpy.context.collection.objects.link(obj)
    bpy.context.scene.camera = obj


def configure_device(scene, choice):
    """Enables the best GPU backend when asked for or available; returns a description."""
    prefs = bpy.context.preferences.addons["cycles"].preferences
    if choice != "cpu":
        for backend in GPU_BACKENDS:
            try:
                prefs.compute_device_type = backend
                prefs.refresh_devices()
            except (TypeError, RuntimeError):
                continue
            gpus = [d for d in prefs.devices if d.type != "CPU"]
            if gpus:
                for device in prefs.devices:
                    device.use = device.type != "CPU"
                scene.cycles.device = "GPU"
                return f"GPU {backend}: " + ", ".join(d.name for d in gpus)
        if choice == "gpu":
            raise SystemExit("--device gpu requested but no GPU backend is available")
    scene.cycles.device = "CPU"
    return "CPU"


def configure_render(scene, samples, width, height, out_path):
    scene.render.engine = "CYCLES"
    scene.render.resolution_x = width
    scene.render.resolution_y = height
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = False
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = str(out_path)
    scene.cycles.samples = samples
    # A fixed sample count, so the time measures the same work as the browser's progressive render.
    scene.cycles.use_adaptive_sampling = False
    scene.cycles.max_bounces = MAX_BOUNCES
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = "OPENIMAGEDENOISE"
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "None"


def render(write_still):
    result = bpy.ops.render.render(write_still=write_still)
    if "FINISHED" not in result:
        raise RuntimeError(f"Blender render did not finish: {sorted(result)}")


def warm_up(scene):
    """Throwaway tiny render on the current device: compiles the kernels so they stay out of the timed one."""
    samples = scene.cycles.samples
    width, height = scene.render.resolution_x, scene.render.resolution_y
    scene.cycles.samples = WARMUP_SAMPLES
    scene.render.resolution_x, scene.render.resolution_y = WARMUP_RESOLUTION
    try:
        started = time.perf_counter()
        render(write_still=False)
        return time.perf_counter() - started
    finally:
        scene.cycles.samples = samples
        scene.render.resolution_x, scene.render.resolution_y = width, height


def render_timed(scene):
    """(warm-up seconds, render seconds); the real render is timed on its own, denoise included."""
    warmup = warm_up(scene)
    started = time.perf_counter()
    render(write_still=True)
    return warmup, time.perf_counter() - started


def render_with_fallback(scene, choice, device):
    """Renders on `device`; with --device auto a failing GPU render is retried once on the CPU.

    Returns (device actually used, warm-up seconds, render seconds, fallback reason or None).
    """
    try:
        return (device, *render_timed(scene), None)
    except Exception as error:
        if choice != "auto" or not device.startswith("GPU"):
            raise
        print(f"GPU render failed ({error}); retrying on the CPU", file=sys.stderr)
        scene.cycles.device = "CPU"
        return ("CPU", *render_timed(scene), f"{device}: {error}")


def main():
    args = parse_args()
    scene_json, public_dir = load_scene(args.scene)
    samples, width, height = render_settings(args, scene_json)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    build_room(scene_json)
    build_rail(scene_json)
    for index, garment in enumerate(scene_json["garments"]):
        import_garment(public_dir, garment, scene_json, index)
    build_spot(scene_json["spot"])
    build_world(public_dir, scene_json["hdri"])
    build_camera(scene_json["camera"])

    args.out.parent.mkdir(parents=True, exist_ok=True)
    configure_render(scene, samples, width, height, args.out.resolve())
    device = configure_device(scene, args.device)
    device, warmup_seconds, seconds, fallback = render_with_fallback(scene, args.device, device)

    report = {
        "render_seconds": round(seconds, 2),
        "warmup_seconds": round(warmup_seconds, 2),
        "device": device,
        "blender_version": bpy.app.version_string,
        "samples": samples,
        "resolution": [width, height],
        "out": str(args.out),
    }
    if fallback:
        report["gpu_fallback"] = fallback
    print(json.dumps(report))


def run():
    try:
        main()
    except Exception as error:  # SystemExit is not an Exception: argparse and missing-file exits pass through
        print(f"spike1.py failed: {type(error).__name__}: {error}", file=sys.stderr)
        sys.exit(1)


run()
