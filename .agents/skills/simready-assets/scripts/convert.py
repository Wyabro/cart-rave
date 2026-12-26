"""Run only in an isolated background Blender process with its bundled OpenUSD."""
import json
import math
from pathlib import Path
import struct
import sys

import bpy
import numpy as np
from mathutils import Vector
from pxr import Usd, UsdGeom, UsdPhysics


def inspect_usd(path):
    stage = Usd.Stage.Open(str(path))
    root = stage.GetDefaultPrim()
    physics = []
    for prim in Usd.PrimRange.Stage(stage, Usd.TraverseInstanceProxies()):
        schemas = [s for s in prim.GetAppliedSchemas() if "physics" in s.lower()]
        attrs = {}
        for attr in prim.GetAuthoredAttributes():
            if attr.GetName().startswith(("physics:", "physx")):
                value = attr.Get()
                # USD uses infinity for unbounded joint break forces and torques.
                # Keep those authored limits readable in strict JSON.
                if isinstance(value, float) and not math.isfinite(value):
                    value = str(value)
                attrs[attr.GetName()] = value if isinstance(value, (int, float, str)) else str(value)
        if schemas or attrs or "Joint" in prim.GetTypeName():
            physics.append({"path": str(prim.GetPath()), "type": prim.GetTypeName(),
                            "schemas": schemas, "values": attrs})
    return {
        "metersPerUnit": UsdGeom.GetStageMetersPerUnit(stage),
        "kilogramsPerUnit": UsdPhysics.GetStageKilogramsPerUnit(stage),
        "upAxis": str(UsdGeom.GetStageUpAxis(stage)),
        "variants": root.GetVariantSets().GetAllVariantSelections() if root else {},
        "physics": physics,
    }


def glb_info(path):
    with path.open("rb") as f:
        magic, version, length, size, kind = struct.unpack("<4sIII4s", f.read(20))
        if (magic, version, length, kind) != (b"glTF", 2, path.stat().st_size, b"JSON"):
            raise ValueError("Invalid GLB container")
        doc = json.loads(f.read(size))
    if any("uri" in item for key in ("buffers", "images") for item in doc.get(key, [])):
        raise ValueError("Expected embedded resources")
    return doc


def tiled_uv(mesh, node):
    """Accept only an unmodified UV layer for UDIM tile assignment."""
    socket = node.inputs["Vector"]
    if socket.is_linked and socket.links[0].from_node.type == "MAPPING":
        mapping = socket.links[0].from_node
        for name, expected in (("Location", 0), ("Rotation", 0), ("Scale", 1)):
            value = mapping.inputs[name]
            if value.is_linked or any(v != expected for v in value.default_value):
                raise ValueError(f"Unsupported UDIM transform on {mesh.name}")
        socket = mapping.inputs["Vector"]
    if not socket.is_linked:
        return mesh.uv_layers.active
    source = socket.links[0].from_node
    if source.type != "UVMAP":
        raise ValueError(f"Unsupported UDIM coordinates on {mesh.name}")
    return mesh.uv_layers.get(source.uv_map) if source.uv_map else mesh.uv_layers.active


def split_udim(meshes):
    """Bake one material per UV tile. Blender's native GLB export can omit tiled faces."""
    variants, images = {}, {}
    for mesh in dict.fromkeys(o.data for o in meshes):
        slots = list(mesh.materials)
        tiled = {}
        for index, mat in enumerate(slots):
            if not mat or not mat.node_tree:
                continue
            maps = [n for n in mat.node_tree.nodes
                    if n.type == "TEX_IMAGE" and n.image and n.image.source == "TILED"]
            if maps:
                tiled[index] = maps
        if not tiled or not mesh.polygons:
            continue
        layers = {tiled_uv(mesh, node) for maps in tiled.values() for node in maps}
        if None in layers or len(layers) != 1:
            raise ValueError(f"Missing or mixed UDIM UV layers on {mesh.name}")
        layer = layers.pop()
        uv = np.empty((len(mesh.loops), 2), dtype=np.float32)
        layer.uv.foreach_get("vector", uv.ravel())
        starts = np.empty(len(mesh.polygons), dtype=np.int32)
        indices = np.empty_like(starts)
        mesh.polygons.foreach_get("loop_start", starts)
        mesh.polygons.foreach_get("material_index", indices)
        counts = np.diff(np.append(starts, len(uv)))
        # A face touching the edge of a tile still belongs to its centre tile.
        offsets = np.floor(np.add.reduceat(uv, starts, axis=0, dtype=np.float64) / counts[:, None])
        used = np.isin(indices, list(tiled))
        offsets[~used] = 0
        uv -= np.repeat(offsets, counts, axis=0)
        local = uv[np.repeat(used, counts)]
        if not np.isfinite(local).all() or (local < -1e-5).any() or (local > 1.00001).any():
            raise ValueError(f"UDIM face spans tiles or has invalid UVs on {mesh.name}")
        for index in tiled:
            use = indices == index
            mat = slots[index]
            for i, (x, y) in enumerate(np.unique(offsets[use], axis=0)):
                if not 0 <= x < 10 or y < 0:
                    raise ValueError(f"Invalid UDIM tile ({x}, {y}) on {mesh.name}")
                number = 1001 + int(x) + 10 * int(y)
                key = (mat, number)
                if key not in variants:
                    variant = mat.copy()
                    variant.name = f"{mat.name}_tile{number}"
                    for source in tiled[index]:
                        path = bpy.path.abspath(source.image.filepath)
                        if "<UDIM>" not in path:
                            raise ValueError(f"Expected a <UDIM> texture path on {mat.name}: {path}")
                        path = path.replace("<UDIM>", str(number))
                        space = source.image.colorspace_settings.name
                        if (path, space) not in images:
                            image = bpy.data.images.load(path, check_existing=False)
                            image.colorspace_settings.name = space
                            images[path, space] = image
                        variant.node_tree.nodes[source.name].image = images[path, space]
                    variants[key] = variant
                if i == 0:
                    mesh.materials[index] = variants[key]
                else:
                    indices[use & (offsets[:, 0] == x) & (offsets[:, 1] == y)] = len(mesh.materials)
                    mesh.materials.append(variants[key])
        layer.uv.foreach_set("vector", uv.ravel())
        mesh.polygons.foreach_set("material_index", indices)
        mesh.update()
    return sorted({number for _, number in variants})


def convert(job):
    path, output = Path(job["path"]), Path(job["output"])
    report = inspect_usd(path)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.wm.usd_import(filepath=str(path), import_guide=False, import_proxy=False,
                          import_render=True, import_visible_only=True, support_scene_instancing=False,
                          import_cameras=False, import_lights=False, import_usd_preview=True,
                          apply_unit_conversion_scale=True, import_textures_mode="IMPORT_NONE")
    bpy.context.view_layer.update()
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH" and not o.hide_render]
    if not meshes:
        raise ValueError(f"No visible meshes in {path.name}")
    # Evaluate actual transformed vertices, not just object-local bounding boxes.
    lo = [math.inf] * 3
    hi = [-math.inf] * 3
    for ob in meshes:
        matrix = ob.matrix_world
        for vertex in ob.data.vertices:
            for i, v in enumerate(matrix @ vertex.co):
                lo[i], hi[i] = min(lo[i], v), max(hi[i], v)
    size = [hi[i] - lo[i] for i in (0, 2, 1)]  # Blender Z up -> glTF Y up.
    if not all(math.isfinite(v) and v > 0 for v in size):
        raise ValueError(f"Invalid dimensions {size}")
    triangles = sum(len(o.data.loop_triangles) for o in meshes)
    tiles = split_udim(meshes)
    if tiles:
        report["udimTiles"] = tiles
    materials = {}
    images = {}
    warnings = []
    for ob in meshes:
        if not ob.data.materials:
            warnings.append(f"No material on {ob.name}")
        for slot in ob.material_slots:
            mat = slot.material
            if not mat or not mat.node_tree:
                warnings.append(f"Missing surface on {ob.name}")
                continue
            nodes = mat.node_tree.nodes
            principled = next((n for n in nodes if n.type == "BSDF_PRINCIPLED"), None)
            if not principled:
                raise ValueError(f"No Principled surface for {mat.name}")
            maps = [n.image for n in nodes if n.type == "TEX_IMAGE"]
            if maps and not ob.data.uv_layers:
                raise ValueError(f"Missing UVs on {ob.name}")
            for image in maps:
                if not image or not all(image.size):
                    raise ValueError(f"Unreadable texture on {mat.name}")
                if image.name in images:
                    continue
                original = list(image.size)
                ratio = min(1, job["textureLimit"] / max(original))
                if ratio < 1:
                    image.scale(*(max(1, round(n * ratio)) for n in original))
                    image.pack()  # Export edited pixels without touching the shared source.
                images[image.name] = {"original": original, "adapted": list(image.size),
                                      "colorSpace": image.colorspace_settings.name}
            materials[mat.name] = {"textures": [i.name for i in maps],
                                   "linked": [s.name for s in principled.inputs if s.is_linked]}
    if not images:
        warnings.append("No imported texture maps. Review the USD preview surface.")
    if not report["physics"]:
        warnings.append("No authored physics found in the selected USD variants.")
    bpy.ops.object.select_all(action="DESELECT")
    for ob in meshes:
        ob.select_set(True)
    scene = bpy.context.scene
    scene["attribution"] = job["credit"]
    bpy.ops.export_scene.gltf(filepath=str(output), export_format="GLB", use_selection=True,
                              export_yup=True, export_extras=True, export_animations=False,
                              export_cameras=False, export_lights=False)
    gltf = glb_info(output)
    exported = []
    for material in gltf.get("materials", []):
        pbr = material.get("pbrMetallicRoughness", {})
        maps = [key for obj in (pbr, material) for key in obj if key.endswith("Texture")]
        exported.append({"name": material.get("name"), "maps": maps})
    if not gltf.get("meshes") or (images and not gltf.get("images")):
        raise ValueError("Export lost meshes or textures")
    if tiles:
        counts = sum(gltf["accessors"][p["indices"] if "indices" in p else p["attributes"]["POSITION"]]["count"]
                     for node in gltf["nodes"] if "mesh" in node
                     for p in gltf["meshes"][node["mesh"]]["primitives"] if p.get("mode", 4) == 4)
        if counts != triangles * 3:
            raise ValueError(f"UDIM export changed triangle count from {triangles} to {counts // 3}")
    if not any(s.get("extras", {}).get("attribution") == job["credit"] for s in gltf["scenes"]):
        raise ValueError("GLB lost attribution")
    report.update(size=size, meshes=len(meshes), triangles=triangles,
                  materials=materials, textures=images, exported=exported, warnings=warnings)
    output.with_suffix(".json").write_text(json.dumps(report, indent=2, allow_nan=False), encoding="utf-8")


def assemble(directory):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    manifest = json.loads((directory / "scene.json").read_text(encoding="utf-8"))
    credits = bpy.data.texts.load(str(directory / "ATTRIBUTION.txt"))
    credits.use_fake_user = True
    templates = {}
    for spec in manifest["instances"]:
        filename = spec["file"]
        if filename not in templates:
            before = set(bpy.context.scene.objects)
            bpy.ops.import_scene.gltf(filepath=str(directory / filename))
            imported = set(bpy.context.scene.objects) - before
            parts = [(o.data, o.matrix_world.copy()) for o in imported if o.type == "MESH"]
            points = [matrix @ vertex.co for mesh, matrix in parts for vertex in mesh.vertices]
            lo = Vector(min(v[i] for v in points) for i in range(3))
            hi = Vector(max(v[i] for v in points) for i in range(3))
            templates[filename] = (parts, (hi + lo) * 0.5)
            for obj in imported:
                bpy.data.objects.remove(obj, do_unlink=True)
        parts, center = templates[filename]
        x, y, z = spec["position"]
        w, h, d = spec["size"]
        if spec["collider"] == "box":
            bpy.ops.mesh.primitive_cube_add(size=1)
            parent = bpy.context.object
            parent.dimensions = (w, d, h)
            bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
            parent.display_type = "WIRE"
            parent.hide_render = True
            bpy.ops.rigidbody.object_add(type="PASSIVE")
            parent.rigid_body.collision_shape = "BOX"
        else:
            bpy.ops.object.empty_add()
            parent = bpy.context.object
        parent.name = spec["name"]
        parent["source"] = manifest["assets"][spec["asset"]]["source"]
        parent["collider"] = spec["collider"]
        parent["sizeYUp"] = spec["size"]
        parent.location = (x, -z, y + h / 2)
        parent.rotation_euler.z = spec["yaw"]
        for mesh, matrix in parts:
            obj = bpy.data.objects.new(mesh.name, mesh)
            bpy.context.collection.objects.link(obj)
            obj.parent = parent
            obj.matrix_basis = matrix
            obj.location = (matrix.translation - center) * spec["scale"]
            obj.scale *= spec["scale"]
    # The glTF importer copies each model's scene extras onto the active scene.
    bpy.context.scene["attribution"] = credits.as_string()
    bpy.ops.file.pack_all()
    bpy.context.preferences.filepaths.save_version = 0
    bpy.context.preferences.filepaths.file_preview_type = "NONE"
    bpy.ops.wm.save_as_mainfile(filepath=str(directory / "scene.blend"))
    # Emit the assembled visual scene for glTF importers. Keep proxy metadata on
    # transform nodes without exporting solid boxes over the original meshes.
    for parent in list(bpy.context.scene.objects):
        if not parent.rigid_body:
            continue
        node = bpy.data.objects.new("proxy", None)
        bpy.context.collection.objects.link(node)
        node.matrix_world = parent.matrix_world.copy()
        for key in ("source", "collider", "sizeYUp"):
            node[key] = parent[key]
        for child in parent.children:
            child.parent = node
        name = parent.name
        bpy.data.objects.remove(parent, do_unlink=True)
        node.name = name
    output = directory / "scene.glb"
    bpy.ops.export_scene.gltf(filepath=str(output), export_format="GLB", export_yup=True,
                              export_extras=True, export_animations=False)
    doc = glb_info(output)
    if doc["scenes"][0].get("extras", {}).get("attribution") != credits.as_string():
        raise ValueError("Incomplete assembled scene attribution")
    proxies = [n for n in doc["nodes"] if "collider" in n.get("extras", {})]
    if len(proxies) != len(manifest["instances"]) or any("mesh" in n for n in proxies):
        raise ValueError("Scene export lost placement data or exposed proxy geometry")


if __name__ == "__main__":
    arg = Path(sys.argv[sys.argv.index("--") + 1])
    if arg.is_dir():
        assemble(arg)
    else:
        for job in json.loads(arg.read_text(encoding="utf-8")):
            convert(job)
