# Midgard Island Studio 0.4.0-rc.1 · Christmas preview

Merry Christmas! I built Midgard for people who want to sketch an island, build a little settlement and take a camera through it. This early release starts you on Kestrel Cay. Try the flyover, reshape the coast, then show me what you make.

**Start here** — Download `Midgard-Island-Studio-0.4.0-rc.1.html` and open it in a desktop browser with WebGL 2. Everything runs locally. If you download the source ZIP, extract the whole folder before opening `index.html`.

## In this build

- Sculpt or flatten terrain in a top-down map or interactive 3D view. Start from Kestrel Cay, another procedurally generated island or a flat map.
- Add site markers, buildings, individual trees, groves, roads and your own OBJ geometry. Inspect transforms, snap placements and move groups.
- Capture camera positions, edit timed transitions and captions, then save a silent WebM flyover.
- Save a project, check placement issues, and export OBJ geometry, a placement list, a camera sequence or a PNG view.

## Tested on Windows

- Node.js 24.20.0 passed 43 checks covering terrain, projection, picking, project validation, geometry, OBJ parsing and timeline behavior. The 66,049 default terrain samples match the original Kestrel Cay 0.2 mesh at export precision.
- Desktop Chrome 159 in headless mode exercised the editor and standalone build. Checks included editing, moving the camera, placing objects, importing geometry, downloading files, undo and redo, recovery after reload, rejecting a malformed project and reopening a saved project.
- The built-in recorder produced a silent 1280 × 720 WebM. Chrome decoded the changing frames over approximately 12 seconds.
- Blender 5.2.2 LTS imported an OBJ exported by the browser with the terrain, road, building and tree. The import preserved four meshes, 66,829 vertices and 132,612 triangles. A separate test checked an imported custom mesh in a saved and reopened scene.

## Before you try it

This is a release candidate. Keep project JSON backups. Older Midgard-1 and Midgard-2 files are supported. The 0.3 format is unverified, so keep your original editor and files. Some large projects can exceed the browser’s local storage quota. The manual save is the portable copy.

WebGL 2 is required. Recording speed depends on browser support and hardware. Other browsers, mobile devices and game integration remain unverified. This build is an independent editor with neutral exports. It does not install a game mod, edit game archives or run story missions.

Please include the browser version and reproduction steps in bug reports. If you share a map, use assets you have the right to share.
