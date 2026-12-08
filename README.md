# KMUTNB Stadium 94 — Interactive Web 3D Digital Twin

**Course:** 010123219 Digital Twin and AI — Lab 03 Assignment  
**Stack:** Vite + Vanilla JS + Three.js  
**Source Assets:**
- `/Users/natpakarn/Downloads/KMUTNB_Stadium_94.blend` exported to `public/models/KMUTNB_Stadium_94.glb`
- `public/models/oiiaioooooiai_cat.glb` (center-field rotating actuator)

## Implemented Lab 03 Steps

1. **Renderer & Lighting Setup (`src/main.js`)**
   - Configured `WebGLRenderer` with `THREE.ACESFilmicToneMapping`, `THREE.SRGBColorSpace`, and `THREE.PCFSoftShadowMap`.
   - Generated Image-Based Lighting (IBL) via `PMREMGenerator` + `RoomEnvironment`, paired with a shadow-casting directional sun light and hemisphere fill light.
   - Added responsive `resize` handling updating pixel ratio, renderer dimensions, and both camera projection matrices.

2. **Load, Calibrate & Articulate `.glb`**
   - Exported the `KMUTNB Stadium | Web Export` collection (76 objects) from `KMUTNB_Stadium_94.blend` to `public/models/KMUTNB_Stadium_94.glb`.
   - Imported via `GLTFLoader`, centered at world origin `(0, 0, 0)` and scaled to a `2.0m` maximum bounding extent using `THREE.Box3`.
   - Loaded `public/models/oiiaioooooiai_cat.glb`, normalized its scale and base offset via `THREE.Box3`, and mounted it on a `THREE.Group` joint (`Cat_Articulation_Joint`) centered on `Kickoff_Spot` in the middle of the field with continuous Y-axis rotation and Play/Pause control.

3. **Dual Camera, POV Presets, Time-of-Day & Telemetry Overlay**
   - Implemented Perspective Orbit + Isometric Orthographic camera toggling on a single `OrbitControls` instance with scale-matched zoom synchronization.
   - Added a Camera POV UI (`Overview`, `On Field`, `On Stair`, `On Stand`, `Team Bench`, `Behind Goal`, `Cat Close-Up`) computed from calibrated mesh bounding boxes with frame-rate independent lerp camera focus.
   - Added a 24-hour Time & Lighting selector (`Dawn`, `Noon`, `Sunset`, `Night` presets + continuous slider) that animates sun angle, sky color, and automatically illuminates the 4 corner floodlights (`Floodlight_Lenses` + `SpotLight`s), grandstand canopy lights (`Stand_Canopy_Light_Bar` + `PointLight`s), and `Scoreboard_Digits` when dark.
   - Added a 3D-projected HTML telemetry status label anchored above the rotating cat actuator showing real-time yaw angle, RPM, and status.

4. **Raycasting & AI Code Audit Log**
   - Implemented `<5px` pointer drag-guarded raycast picking using canvas-relative NDC coordinates and an inspector panel showing mesh name, group, material, calibrated/real-world dimensions, and triangle count.

---

## AI Code Audit Notes (Bugs Caught & Fixed)

1. **Exporting `Studio_Backdrop` broke `2.0m` `Box3` calibration:**
   - *Bug:* Exporting the entire `.blend` scene included the `Preview Camera and Lighting` collection (`Studio_Backdrop` is a `2000m × 2000m` plane), which caused `Box3` normalization to shrink the entire stadium to ~0.13m.
   - *Fix:* Exported only the `KMUTNB Stadium | Web Export` collection (76 meshes/empties) and excluded `Studio_Backdrop`, `Stadium_Overview`, and `Afternoon_Sun`.

2. **Centering & grounding an external `.glb` actuator on the pitch:**
   - *Bug:* Adding an uncalibrated third-party `.glb` (`oiiaioooooiai_cat.glb`) directly to `(0, 0, 0)` leaves it oversized and floating/sinking relative to the `2.0m`-calibrated stadium pitch.
   - *Fix:* Measured `rawCatBox` via `THREE.Box3`, scaled the cat to `0.24m` max extent, offset its X/Z center to `0` and `min.y` to `0`, and placed `Cat_Articulation_Joint` at the `Kickoff_Spot` bounding-box center and top Y.

3. **Mutating shared materials during raycast highlight:**
   - *Bug:* Setting `hit.object.material.emissive` directly highlighted every stadium mesh sharing that material (e.g., `Concrete`, `Galvanized Steel`, `Ivory Paint`).
   - *Fix:* Cached `mesh.userData.originalMaterial`, cloned the material before applying the highlight emissive color, and disposed/restored the clone on deselection.

4. **3D-projected HTML label mirroring & camera lerp fighting user drag:**
   - *Bug:* Projecting a 3D anchor without checking `projected.z > 1` causes the HTML label to appear mirrored on screen when the anchor is behind the camera; also, running a camera lerp without cancelling on `OrbitControls` `'start'` fights user drag input.
   - *Fix:* Guarded projection with `projected.z > 1 || projected.z < -1` (hiding the label when clipped) and cleared `focusGoal` inside `controls.addEventListener('start', ...)`.

5. **Orthographic-to-Perspective zoom mismatch & `<5px` drag guard:**
   - *Bug:* Switching back from `OrthographicCamera` to `PerspectiveCamera` without converting `orthoCamera.zoom` back into an equivalent camera-to-target distance caused sudden framing jumps; similarly, firing raycasts on `click` without a `<5px` `pointerdown`→`pointerup` distance check triggered unintended part picks after orbiting.
   - *Fix:* Computed equivalent perspective distance from `ORTHO_FRUSTUM_SIZE / orthoCamera.zoom` on toggle and added a `<5px` Euclidean pointer-travel guard plus `canvas.getBoundingClientRect()` NDC conversion.

6. **Frustum near/far precision & coplanar decal Z-fighting:**
   - *Bug:* Setting a very small `near` plane (`0.005`) with a large `far` plane (`100`) stretched `far/near = 20,000`, starving the WebGL depth buffer so millimeter-thin coplanar layers (`Mowing_Stripes`, pitch/track lines, and `Scoreboard_Digits`) flickered across the `2.0m`-calibrated stadium.
   - *Fix:* Tightened both cameras to `near = 0.025`, `far = 12` (`far/near = 480`), enabled `logarithmicDepthBuffer: true` on `WebGLRenderer`, and applied layered `polygonOffset` via `applyDepthBiasToCoplanarMesh()`.

---

## Development

```bash
npm install
npm run dev
npm run build
```
