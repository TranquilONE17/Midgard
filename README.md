# Midgard Island Studio

**Christmas Early Access Preview · v0.4.0-rc.1**

**[Download the standalone editor](https://github.com/TranquilONE17/Midgard/releases/download/v0.4.0-rc.1/Midgard-Island-Studio-0.4.0-rc.1.html)** · [Watch the Kestrel Cay flyover](https://github.com/TranquilONE17/Midgard/releases/tag/v0.4.0-rc.1) · [Download the source ZIP](https://github.com/TranquilONE17/Midgard/releases/download/v0.4.0-rc.1/Midgard-0.4.0-rc.1-source.zip)

Build an island, place a settlement and fly a camera over it. Midgard runs in a desktop browser. The starter island is Kestrel Cay, an original 4 × 4 km landscape with a sheltered bay, offshore islands and a mountain ridge.

![Kestrel Cay, rendered in Midgard](docs/kestrel.png)

## Open the editor

Download the standalone HTML from the release and open it in a current desktop browser with WebGL 2 enabled. Or extract the entire source ZIP and open **index.html**, leaving the folders beside it. No game installation, account, server, package manager or network connection is required. Desktop Chrome is the tested browser.

1. Select **Preview flyover** to see Kestrel Cay. Press **Escape** to return to the map.
2. Open **Terrain**. Drag to raise land. Use **Map** to see the seabed. **Flatten** samples the elevation where the drag starts.
3. Choose **Objects → Building**. Click to place a block. Set dimensions and yaw in the inspector, then choose **Level footprint**. Add a road by clicking both ends.
4. Choose **Shots**. Capture a camera position, move the view and capture another. Set the transition and duration on the first shot, then press **Play**.
5. Choose **Save project**. Reopen the downloaded `.midgard.json` with **Open**. Use **Check map** before exporting.

### Controls

| Action | Mouse or keyboard |
| --- | --- |
| Sculpt or place | Left click or drag with the selected tool |
| Orbit in 3D | Right drag, or left drag in Shots |
| Pan and zoom | Shift-drag or middle drag, then scroll |
| Move a group | Select / move, Ctrl-click or Cmd-click more models, then drag a selected model |
| Select multiple rows | Shift-click, Ctrl-click or Cmd-click in the scene list |
| Duplicate or delete | Ctrl/Cmd D or Delete |
| Undo and redo | Ctrl/Cmd Z and Ctrl/Cmd Shift Z, or Ctrl Y |
| Recenter, cancel, save | H, Escape, Ctrl/Cmd S |

The scene list displays up to 250 matches. Search for a type or number to narrow the list. Hidden groups remain in the project and geometry exports. Snap rounds placement and movement to 25 m. The reference grid is 250 m.

## Files and data

| Output | Use |
| --- | --- |
| Project JSON | Editable terrain, objects, embedded custom meshes and camera sequence |
| Wavefront OBJ | Terrain, buildings, sampled road surfaces, trees and placed mesh geometry |
| Layout JSON | Placement transforms, mesh references and site markers |
| Camera JSON | Ordered camera poses, captions, segment lengths and transitions |
| PNG | Rendered map without the editor interface and marker labels |
| Silent WebM | Camera sequence with captions, up to two minutes, at 1280 × 720 |

Choose **Record WebM** and leave the window visible until the download starts. Recording uses browser support for canvas capture and WebM. The frame rate depends on the computer. The recording includes all model layers. Each camera moves to the next over its assigned duration. Cut holds until the next shot. The last camera holds.

All map coordinates are in metres. The origin is the center at sea level, +X east, +Y north and +Z up. Yaw is counterclockwise from east. For Blender OBJ import use Y forward and Z up. A full terrain has 257 × 257 samples spaced 15.625 m apart. The land area is an estimate from dry samples.

### Keep your work

- Download a project JSON before closing the editor. **Recover autosave** can restore a single snapshot in the same browser when storage permits. A previous snapshot is protected on startup until you restore or replace it. Browser limits, a different file location or private browsing can make local recovery unavailable.
- Project formats Midgard-1, Midgard-2 and Midgard-4 are supported. The 0.3 file format is unverified and rejected. Keep old projects and their original editor.
- Import original or properly licensed Z-up OBJ models. Mesh import reads vertices and faces, ignoring materials and external files. Initial placement fits the largest extent to 65 m. Adjust the dimensions in the inspector. Save the project to retain the imported geometry.
- Projects are limited to 16 MB, 5,000 placements, 120 camera keys and 30 imported meshes. An OBJ asset can have up to 20,000 vertices, 30,000 triangles and 4 MiB of text. The mesh library has a 12 MB import limit. A shared complexity limit also applies. The full terrain OBJ is intended for 3D tools. Reopen projects with their JSON.
- A shared project JSON includes the names and geometry of imported meshes. Check those before sharing.

## Scope of this preview

The island editor is standalone and engine independent. It creates block buildings, straight terrain-following road segments, trees, custom mesh placements and reference markers. Water shading, lighting and the height palette are preview effects. Roads do not automatically form intersections or bridges. Camera tracks animate viewpoints and captions. Character performances, native missions, collisions, navigation and game archive writing are outside this release. No game binaries or extracted assets are included.

## Develop and verify

The source uses plain browser scripts. Edit the files under `src/`, open `index.html` and refresh. Node.js 24 is the tested development runtime.

```sh
node --test
node tools/build.cjs
```

The build produces a standalone HTML file in `dist/`. To run the optional browser tests with desktop Chrome installed, install Playwright in a development checkout.

```sh
npm install --no-save --no-package-lock playwright@1.62.1
node tools/browser.cjs --chrome
node tools/browser.cjs --chrome dist/Midgard-Island-Studio-0.4.0-rc.1.html
node tools/video.cjs dist/Midgard-Island-Studio-0.4.0-rc.1.html
```

Check an exported scene in Blender with a temporary background scene.

```sh
blender --background --factory-startup --python-exit-code 1 --python tools/check_blender.py -- map.obj
```

See [the release notes](RELEASE.md) for test coverage and known limitations. When reporting a problem, include your browser, the exact steps and a small example with no private assets.

Created with AI-assisted development. The terrain generator preserves the original Midgard 0.2 Kestrel Cay landscape.
