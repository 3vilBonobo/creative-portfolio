# Aquarium environment and runtime checkpoint

The Blender master remains the source for composition, materials and placement. The runtime sample is an isolated asset study. Its browser lighting and four representative assets cover only part of the tank.

## Master geometry

I counted evaluated Geometry Nodes placements in Blender 5.3.0, triangulated each referenced prototype in memory and multiplied by its placement count. For the banks, separate objects sharing the same donor mesh count as placements. Glass, substrate, wood, camera guides and the off-camera botanical library are excluded from the following table.

| Geometry | Starting master | Refined master |
|---|---:|---:|
| Plant prototypes / placements | 13 / 6,423 | 14 / 6,423 |
| Unique plant triangles | 21,650 | 22,602 |
| Plant triangles across placements | 10,329,538 | 10,432,654 |
| Unique stone meshes / placements | 2 / 26 | 2 / 30 |
| Unique stone triangles | 1,162,777 | 1,162,777 |
| Stone triangles across placements | 4,810,771 | 5,075,259 |

The largest single cost is the first moss tuft at 1,993 placements × 2,510 triangles = 5,002,430. All three moss prototypes together account for 6,523,490. The two carpet prototypes account for 1,972,920. Among the rocks, Coast Land Rocks contributes 3 × 1,096,655 and Boulder contributes 27 × 66,122. Four new small anchoring stones share the boulder mesh. Their modest screen area makes them candidates for a lower LOD than the exposed bank faces. The driftwood adds 226,120 triangles before any runtime simplification.

**Camera contribution.** I projected each transformed prototype bounding box into the saved front and orbit cameras. At 1,800 × 806 the starting median projected extent was 77 pixels for the most common moss tuft, 56 for the most common carpet runner, 77 for the first broadleaf and 258 for the boulder. In the refined frontal frustum the intersecting bounds represent up to 15,388,849 plant and rock triangles. Both wider orbits include all 15,507,913. Bounds intersection includes buried, occluded and back-facing geometry.

A separate low-resolution opaque surface-ID render estimated front-frame coverage at 20.76% stone, 10.85% moss, 5.08% individual carpet runners, 4.39% broadleaf, 5.35% grass and 3.12% stem. Ground and carpet underlayer are grouped together. The proxy removes water, glass and backing, treats masked material as opaque, and excludes reflected/refracted paths. These figures measure occupied screen area. They do not measure shading time.

**Submissions.** For plants and rocks alone, drawing each placement and its material groups separately would require 9,052 submissions in a single unculled colour pass. Grouping by shared prototype and material yields a theoretical minimum of 19. Group bounds, spatial batching, shadow passes and differently configured materials change that count. Instancing shares geometry storage and reduces draw calls. Each submitted instance still processes its geometry. The sample viewer's actual colour-pass counters are separate from these master estimates. [Three.js InstancedMesh](https://threejs.org/docs/pages/InstancedMesh.html)

**Textures.** The master packs six 1K rock maps and two 1K botanical maps. Eight uncompressed RGBA8 GPU textures at 1,024 squared require 32 MiB at the base level or approximately 42.7 MiB with full mip chains. This is a format assumption. The packed reference overlay, framebuffers, shadows, geometry and driver overhead are excluded.

The [machine-readable census](review/geometry-checkpoint.json) includes individual prototypes and all three cameras. Reproduce the final census by opening the master in background Blender and passing `--python aquarium-production/authoring/measure_environment.py -- coverage`. That script changes materials in memory for the coverage study and exits without saving.

## Export behaviour of the installed tools

The included `authoring/check_gn_export.py` selected one real crown point mask with 28 points and invoked Blender's installed exporter twice. With modifiers applied, GPU instancing enabled and the Geometry Nodes mesh option off, the file contained one empty node and zero meshes. Enabling `export_gn_mesh` produced one shared mesh and an `EXT_mesh_gpu_instancing` batch with 28 transforms. The test excluded materials to isolate the instance mechanism. The runtime sample tests materials, transforms and rendering together. The installed exporter also supports linked mesh objects under a common parent. [Blender 5.3 glTF manual](https://docs.blender.org/manual/nb/5.3/addons/scene_gltf2.html) · [Three.js GLTFLoader](https://threejs.org/docs/pages/GLTFLoader.html)

## Triangle budgets for a complete environment

The following allocations are planning examples for one primary colour pass. They let a future runtime build test whether the original budgets are plausible at the current planting density.

| Target | Reserve for all hardscape, wood, optics and terrain | Available for plants | Average triangles per placement at 6,423 plants |
|---|---:|---:|---:|
| Desktop, 1,500,000 | 350,000 | 1,150,000 | 179 |
| Medium, 600,000 | 160,000 | 440,000 | 68 |
| Constrained mobile, 250,000 | 80,000 | 170,000 | 26 |

An individual close-up asset can exceed its average allocation when a larger group falls below it. The mobile case requires a change in representation or visible placement count. The current wood alone exceeds the entire mobile hardscape allocation. Preserve the frontal canopy silhouette, bank crests and exposed runner edges first. Use lower geometry for buried rocks, rear plant interiors and crown undersides. For a narrow ±15° orbit, batches of tightly cropped foliage cards are worth comparing against geometry, especially in the carpet interior. Measure alpha overdraw on the target device, including transparent water and shadow passes, before treating a triangle budget as achieved. [Grass rendering and card coverage](https://developer.nvidia.com/gpugems/gpugems/part-i-natural-effects/chapter-7-rendering-countless-blades-waving-grass) · [Topology-aware simplification](https://github.com/zeux/meshoptimizer)


## Representative export and browser checkpoint

The GLB contains four meshes, five materials, eight PNGs and three instancing groups with 28 plant transforms. It is 5,061,264 bytes. The browser test used Chrome 158, Node 22.23.5 and Three.js r185 on ANGLE Intel D3D11. It rendered 14,295 triangles in five draws at desktop and simulated phone widths. Unload released eight textures and returned to zero geometries, one retained renderer texture and zero draws on repeated cycles. No browser exceptions were recorded. This isolates the specimen workload from the full tank.

| Specimen | Source vertices / triangles | Derived vertices / triangles |
|---|---:|---:|
| Boulder | 33,063 / 66,122 | 2,481 / 4,958 |
| Moss | 3,490 / 2,510 | 200 / 130 |
| Carpet runner | 846 / 984 | 440 / 393 |
| Broadleaf | 1,440 / 1,896 | 590 / 568 |

The re-import comparison uses matching cameras and lighting. The rock retains its silhouette and material with softer small ridges. The reduced moss is thinner close up. The post-export rock has zero open edges after position welding, zero non-manifold edges and zero inconsistent paired windings. The open Coast Land Rocks donor still requires its own simplification check. The GLB uses 16.8 MiB of estimated RGBA8 base-level texture storage or 22.3 MiB with full mip chains.

[GLB](runtime/representative.glb) · [Visual comparison](runtime/asset-comparison.png) · [Export metrics](runtime/asset-metrics.json) · [Browser data](viewer/browser-check.json)

## Short carpet within the supported camera range

The front and ±15° views are the approval envelope. A derived test replaced 895 of 2,005 carpet runners with 44-triangle patches of short blades and leaves. The total carpet fell from 1,972,920 to 1,131,620 placed triangles, a 42.6% reduction. Matching renders showed continuous green coverage at all three angles. The substitute adds more upright, fine texture across the floor. The front rim and outer margins retain the original runners. This in-scene proof is reproducible with the master open in background Blender and --python aquarium-production/runtime/check_carpet_lod.py. The representative GLB above still uses the separate 393-triangle runner derivative.

[Three-angle comparison](review/carpet-lod-comparison.png)

## Milestone C whole-tank preview

Run the following from the portfolio root, supplying your existing locked Three.js installation if it is outside this checkout.

```powershell
& 'C:/Program Files/Blender Foundation/Blender 5.3/blender.exe' -b aquarium-production/authoring/aquarium-composition.blend --python-exit-code 1 --python aquarium-production/runtime/build_environment.py
node aquarium-production/viewer/serve.mjs <path-to-node_modules/three>
```

Open http://127.0.0.1:4178/?environment. The browser supports a ±15° azimuth range. The master uses a small rear terrain lift and two light rush prototypes with 60 triangles per clump. The export keeps the evaluated placements, reduces large scan geometry once per shared donor and uses opaque short geometry for carpet interiors, moss tips and supporting greenery. Rock and leaf colors use UV-space emission bakes, with independent rock normal and roughness maps. Wood and terrain carry vertex colour variation in the export. Static tank lines and a tinted surface serve as browser presentation approximations.

The GLB contains 20 meshes, 19 materials, 9 images and 909,947 placed triangles in 9,131,484 bytes. Blender flagged the simplified coastline mesh as potentially invalid. Its visible banks render, but a dedicated topology check is still needed. The browser lighting, moss volume, rock contact shading and water response differ visibly from Cycles. Photographic wood mapping, dedicated AO, hybrid moss cores and underwater reflections remain open.

[Technical art foliage workflow](https://www.exp-points.com/ben-keeling-environments-foliage-and-materials) · [Blender baking](https://docs.blender.org/manual/en/latest/render/cycles/baking.html) · [Unity production optimization](https://activation.unity3d.com/blog/industry/book-of-the-dead-quixel-wind-scene-building-and-content-optimization-tricks)

Chrome 158 and Three.js r185 on Intel Graphics through ANGLE D3D11 rendered 23 draws and 909,951 triangles, including the preview surface. Desktop viewport was 1280 × 800 with a 1280 × 626 canvas. Simulated phone viewport was 390 × 844 with a 390 × 623 canvas. Sixty requestAnimationFrame intervals during forced preview redraws had a 16.7 ms median and 16.8 ms 95th percentile. This measures callback cadence, rather than GPU render time. Repeated unloads left two reusable optics geometries and one renderer texture, with no asset geometry remaining. The phone check reported no overflow or console errors.

[Desktop capture](viewer/environment-browser-review.png) · [Phone simulation](viewer/environment-mobile-review.png) · [Browser data](viewer/environment-browser-check.json)

## Matched-camera visual parity

Run the Milestone C build again to generate environment.glb plus reference-camera.json. The latter records the Blender reference transform in Y-up coordinates, projection derived from Blender's camera frame, focal length, aspect and light transforms. The complete-view reference has a 57 mm lens, 16.09693° vertical FOV and a 1800:806 frame. Orbit and zoom operate around the framed tank. Use make_parity_comparison.ps1 after rendering the Blender and browser captures.

The wood uses the local CC0 Dead Tree Trunk 02 photographs. UVs follow nearby branch guide directions. The baked albedo is graded towards weathered grey-brown, with separate tangent normal and roughness textures. The viewer uses AgX and three directional contributions based on the Blender fixture axes. The static contact bake traces 12 short hemispherical rays per vertex. It stores a separate _CONTACT attribute on five hardscape meshes. Rock contacts are local to the shared prototype, so placement-specific occlusion lives primarily on the flooring and wood. Water uses a single quad with Fresnel weighting, rippled normals and an approximate canopy reflection. The browser has no secondary reflection rendering pass.

The final coast derivative exported without the previous invalid mesh warning. A separate position-welded GLB check found 13,157 triangles on that mesh, zero geometric degenerates, zero non-manifold edges and zero inconsistent paired windings. The open scan retains 265 boundary edges, one zero-area UV triangle and 32 triangles opposed to their mean corner normals after smoothing. The closed boulder has zero boundary edges and zero opposed faces. Browser verification confirmed the wood's sRGB base colour plus separate normal and roughness maps.

Chrome 158 and Three.js r185 on ANGLE Intel D3D11 submitted 909,949 triangles in 22 draw calls at 1280 × 800, with a 1280 × 573 canvas. The median and p95 of 60 requestAnimationFrame intervals were 16.7 and 16.9 ms. These are redraw callback intervals, rather than GPU timing. A 390 × 844 phone simulation used a 390 × 174 canvas and reported no overflow or browser exceptions. Repeated unloads left two reusable optics geometries and one renderer texture. The GLB is 13,737,136 bytes. Compared with Cycles, the browser still shows weaker water and side-glass reflections, darker broad mineral faces and simpler carpet shading.

[Matched comparison](review/parity-comparison.png) · [Browser data](viewer/environment-browser-check.json) · [Dead Tree Trunk 02](https://polyhaven.com/a/dead_tree_trunk_02) · [Three.js colour management](https://threejs.org/manual/pages/color-management.html) · [Three.js standard material](https://threejs.org/docs/pages/MeshStandardMaterial.html)

## Final runtime visuals and fish handoff

The full preview uses the same authored tank and approved reference camera. Exported moss tufts use irregular 7-sided rings with 12 sparse leaf tips. The raised banks and floor receive separately graded diffuse and OpenGL normal maps from the same CC0 scan. Leaf clusters at selected carpet placements stay geometric. Static contact remains separate in _CONTACT. The viewer applies it to indirect light and mildly attenuates direct light near contacts. A low-energy cool fill lifts exposed rock faces. We evaluated environment lighting but retained the compact light rig and local contact bake for this preview. A baked irradiance map together with the existing lights would duplicate lighting contributions. [Poly Haven Forest Leaves 02](https://polyhaven.com/a/forest_leaves_02) · [Three.js standard material](https://threejs.org/docs/pages/MeshStandardMaterial.html) · [Three.js PMREM](https://threejs.org/docs/pages/PMREMGenerator.html)

Ripples and caustics share a time uniform. The pane tint and surface Fresnel use view angle. The caustic term modulates the direct-light result on hardscape without additional render passes. Idle redraws are limited to roughly 24 Hz, pause for reduced motion and skip hidden tabs. Camera input still redraws immediately.

Use the master as the source for fish staging. The GLB is in metres with Y up, the waterline is Y = 0.414 m, and the existing Midwater school clearance and Valley clearance guides are starting points for checking routes against the current rocks and plants. Keep fish meshes and swim clips in separate assets so their rendering and animation costs can be profiled independently.

Final Chrome 158 / Three.js r185 validation on Intel Graphics through ANGLE D3D11 measured 816,611 submitted triangles and 24 draw calls in the 1280 × 573 drawing buffer. This is 10.3% fewer triangles than the preceding desktop check. The GLB is 18,671,040 bytes. Sixty forced redraw callbacks had 16.7 ms median and 16.8 ms p95 intervals, with 12 idle animation draws during a separate 600 ms interval. Callback timings do not measure GPU duration. The 390 × 844 phone simulation used a 390 × 174 buffer and passed load, reload and overflow checks. Chrome confirmed the colour and normal maps for carpet, moss and banks. The reduced-motion check held the shader clock steady and two unload cycles returned to three reusable optics geometries and one renderer texture.

The coastline derivative has no degenerate triangles or inconsistent paired edge windings. Its nine remaining faces opposed to their mean corner normals are down from 32. No obvious coastline break was found in the frontal and right-oblique screenshots. The fronds remain visibly simplified at close range. The carpet reads as a textured mat below the leaves and the water reflection is a stylized approximation.

[Front capture](review/parity-browser.png) · [Right oblique](review/runtime-oblique.png) · [Browser data](viewer/environment-browser-check.json)

## Living portfolio preview

The integrated portfolio lazily loads the same environment GLB. The living pass adds one 22-instance cardinal tetra batch, a pooled food batch capped at 18, and 64 suspended points. The shared fish atlas is drawn in code at 512 × 256. Fish use 30 Hz steering, coarse clearance volumes and a GPU body wave. Plants bend from their local root with the same mathematical current that drifts food and particles. Tank-bounded absorption and restrained scattering run in the existing material pass. Reduced motion pauses simulation and disables feeding while retaining the framed scene.

Chrome at 1440 × 900 submitted 823,197 triangles, 27 draw calls, 64 points and 12 lines during feeding. The preceding static checkpoint reported 816,611 triangles in 24 draw calls. Across 180 requestAnimationFrame callbacks, the living check measured about 16.7 ms median and 16.8 ms p95. Actual aquarium drawing is throttled and these callbacks do not measure GPU duration. The tablet and phone results are viewport simulations. Coarse obstacle avoidance is an approximation, and this pass does not certify performance on physical phones.

Implementation references only. No external aquarium repository code or fish artwork was reused. [Reynolds steering](https://www.red3d.com/cwr/steer/gdc99/) · [Cardinal tetra footage](https://fluvalaquatics.com/us/videos/species-spotlight-cardinal-tetra) · [Three.js instancing](https://threejs.org/docs/pages/InstancedMesh.html)

The final presentation tuning caps school cruising at 0.056 m/s and food pursuit at 0.077 m/s. A slower, larger tail wave starts behind the head. Food uses small dark crumbs with individual scale and tumbling. The glass uses two low-resolution static reflection captures per opening, with no recurring reflection pass. A softly graded rear panel adds a sky-like backing behind the water.

The side mirrors now use 768 × 384 captures once per opening and approach full reflectance at shallow angles. The back panel grades from muted green below to cooler blue above a broad, softly lit horizon. Ten rising bubbles share the same Points draw call as the suspended particles and drift with the existing current. Reduced-motion mode freezes both.
