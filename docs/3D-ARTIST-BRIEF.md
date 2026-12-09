# Zeeshine website — 3D asset brief

The Zeeshine website is a scroll-driven 3D story played in the browser (three.js), and **80% of visitors are on mobile phones**.
Every asset must look premium *and* load fast on a mid-range Android phone over 4G.

**The story the visitor scrolls through:**

| # | Chapter | What happens |
|---|---|---|
| 00 | The plant | The Zeeshine factory/warehouse assembles itself |
| 01 | On the road | A branded Zeeshine truck drives from the plant into town |
| 02 | Unloading | Truck doors open, a bundle of roofing sheets comes out |
| 03 | Installing | Sheets are laid one by one onto a house roof |
| 04 | Neighbourhood | Camera rises over a town of houses with coloured Zeeshine roofs |
| 05 | Monsoon | Storm, rain, lightning *(done in code, no asset needed)* |
| 06 | Above the clouds | Camera goes above the clouds *(done in code, no asset needed)* |

Sky, clouds, rain, lighting changes, camera, roads layout and ground are handled in code. **We only need the objects below.**

---

## 1. Deliverables

### A. Roofing sheet — the product (highest priority)
`zs_sheet.glb`
- One colour-coated **trapezoidal profile roofing sheet**, the hero product. Must look like real coated steel: crisp ribs, slight sheen, fine edge detail.
- Size: **1.25 m wide × 4.0 m long** (we scale the length in code), ~0.5 mm thick, rib height ~30 mm.
- **Colour is set by code**, so: base colour texture neutral/white or greyscale (no baked colour), material named `sheet_paint`.
  Brand colours it will be tinted to: Ruby `#B5232F`, Jade `#16806B`, Celestial Blue `#3B7FCC`, Pearl `#ECEAE3`, Royal Blue `#0B57B0`.
- Optional second material `sheet_film` for the printed protective film / brand print on the underside.
- Budget: **≤ 2,000 triangles, ≤ 300 KB**.

### B. Sheet bundle on pallet
`zs_bundle.glb`
- A stack of ~9 sheets strapped on a wooden pallet (yard stock and the bundle unloaded from the truck).
- Sheets as **one mesh named `bundle_sheets`** using material `sheet_paint` (recoloured in code), pallet + straps separate (`bundle_pallet`).
- Approx. 1.9 m × 4.1 m footprint, ~0.7 m tall.
- Budget: **≤ 5,000 triangles, ≤ 400 KB**.

### C. Delivery truck (hero)
`zs_truck.glb`
- Modern Indian cab-over delivery truck with a box container, Zeeshine branded (logo files provided separately).
- Approx. **9.5 m long × 2.5 m wide × 3.9 m tall**, wheels on the ground at Y = 0, truck facing **+X**.
- Separate, named moving parts (pivot points exactly where stated):

| Node name | Pivot |
|---|---|
| `door_L`, `door_R` | rear container doors, pivot on the hinge line |
| `wheel_FL`, `wheel_FR`, `wheel_RL`, `wheel_RR` (+ `wheel_RL2`, `wheel_RR2` if twin) | centre of the wheel, spin axis = Z |
| `cargo` | empty node inside the container where the bundle sits |
| `headlights`, `taillights` | separate meshes (we make them glow at night/in the storm) |

- Logo/branding on the container sides as a **separate decal material** `truck_branding` so we can update it.
- Budget: **≤ 50,000 triangles, ≤ 1.2 MB**. Also a **LOD1 ≤ 15,000 triangles** for low-end phones.

### D. The plant / warehouse (hero)
`zs_plant.glb`
- Steel-frame factory shed with Zeeshine sign board, roller shutter, Royal Blue sheet roof.
- Approx. **12.8 m × 10.8 m footprint, 5.2 m eave height, ridge ~7.0 m**, front (shutter) facing **+X**.
- It **assembles itself on screen**, so parts must be separate, named groups:

| Group | Contents |
|---|---|
| `plant_base` | concrete plinth |
| `plant_frame` | columns + rafters (each column its own mesh is ideal: `col_01…`) |
| `plant_walls` | wall cladding panels (each panel its own mesh: `wall_01…`) |
| `plant_roof` | roof sheets (each sheet its own mesh: `roof_01…`, material `sheet_paint`) |
| `plant_details` | shutter, sign board (logo as material `plant_logo`), gutters, windows, ridge |

- Budget: **≤ 40,000 triangles, ≤ 1 MB**.

### E. Main house (the install site)
`zs_house_main.glb`
- Single-storey Indian residential house, plastered walls, front door, windows.
- Approx. **8 m × 6 m, 3 m wall height on a 0.3 m plinth, ridge ~5.3 m**, front facing **+Z**.
- **No roof sheets**, only the roof **purlins/battens** (`house_purlins`), because the sheets are placed one by one in code.
- Include empty nodes `roof_slot_01 … roof_slot_10` (5 per slope) placed where each sheet should land, and `ridge_cap` as a separate hidden-able mesh.
- Budget: **≤ 15,000 triangles, ≤ 600 KB**.

### F. Town houses (repeated in code)
`zs_house_a.glb`, `zs_house_b.glb`, `zs_house_c.glb`, `zs_house_d.glb`
- 4 different small Indian houses / shops (different widths, one with a small shop front, one two-storey).
- Footprints between **6–9 m × 5–7 m**, 2.5–3.4 m walls.
- Roof as one mesh named `roof` using material `sheet_paint` (we recolour per house).
- Budget: **≤ 6,000 triangles and ≤ 300 KB each**. These are repeated ~20 times, so keep them lean.

### G. Trees and bushes (repeated in code)
`zs_tree_a.glb` (neem/mango type, broad), `zs_tree_b.glb` (tall, narrow, e.g. ashoka/coconut), `zs_bush.glb`
- Height: tree A ~7–9 m, tree B ~8–10 m, bush ~1–1.5 m.
- Leaves as **alpha-cutout cards** (no transparency blending), trunk + leaves as max 2 materials.
- Budget: **≤ 6,000 triangles each (bush ≤ 1,500), ≤ 400 KB each**.

### H. Optional props (nice to have)
`zs_props.glb`: street lamp, electric pole, boundary wall segment, gate, forklift, a parked scooter/car.
Each **≤ 3,000 triangles**, all props together **≤ 800 KB**.

---

## 2. Total budget

| | Limit |
|---|---|
| **All files together** | **≤ 6 MB** (target 4–5 MB) |
| Triangles visible on screen at once (after repetition) | ≤ 300,000 |
| Materials per asset | as few as possible (ideally 1–3) |
| Texture size | max **2048 px** for heroes (truck, plant), **1024 px** for everything else |

---

## 3. Technical requirements (all assets)

**Format**
- **glTF 2.0 binary (`.glb`)**, one file per asset.
- Units: **metres**, **Y-up**, real-world scale.
- Origin at the **centre of the footprint on the ground** (Y = 0). Apply all transforms (scale = 1, rotation = 0).
- Clear, English node and material names as listed above (no `Cube.001`).
- No cameras, no lights, no unused data in the file.

**Materials and textures**
- PBR **metallic/roughness** (glTF standard): Base colour, Normal, ORM (Occlusion-Roughness-Metallic packed).
- Textures compressed as **KTX2 (Basis Universal)**: ETC1S for base colour, UASTC for normal maps.
- Share texture sheets/atlases between parts of the same asset.

**Lighting (important for looks on mobile)**
- **Bake ambient occlusion** into the ORM texture for every asset.
- For the plant, truck and main house, also **bake soft shadows / lightmap into a 2nd UV channel (UV1)**. The sun comes from the **front-left, high (≈ 50° elevation)**.
- Don't bake sky colour or strong colour casts, because the scene changes from sunny to monsoon.

**Geometry compression**
- **Meshopt** compression (preferred) or Draco.
- Recommended tool: [glTF-Transform](https://gltf-transform.dev)
  `gltf-transform optimize input.glb output.glb --compress meshopt --texture-compress ktx2`

**Animation**
- Not required. We animate the doors, wheels and assembly in code using the named nodes.
- If you add animations, name the clips (`doors_open`, `wheels_roll`).

---

## 4. Delivery checklist

- [ ] One `.glb` per asset, named exactly as above
- [ ] Each file within its triangle and size budget
- [ ] Opens correctly in https://gltf-viewer.donmccurdy.com (check scale, materials, no errors)
- [ ] Node / material names match this brief
- [ ] Pivot points correct for doors and wheels
- [ ] A screenshot of each asset, plus the source files (`.blend` / `.max` / `.fbx` + full-res textures) in a separate folder
- [ ] Licence: all work and textures owned by / transferable to Zeemium Industries, no third-party assets with restrictive licences

**Priority order:** A Sheet → C Truck → D Plant → E Main house → F Town houses → G Trees → B Bundle → H Props.
Deliver the truck first as a test so we can check the pipeline before the rest is made.
