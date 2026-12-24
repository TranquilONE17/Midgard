# Directing The Abyssal Signal

Open **Story** from the map. For a quick comparison, choose **03 The wake-up**, scrub to about 12 seconds, then change **Reveal**. The window stays in the same place while the threat and the radio line change.

## Rehearse the mission

| Scene | What starts it in Playtest | What carries forward |
| --- | --- | --- |
| The find · 9 s | Take the relic at the wreck, then surface | The last piece is ready for the case |
| The case · 12 s | Place the relic in the rig cabin | A deadline is set once, 48 game hours by default |
| The wake-up · 16 s | Reach the deadline and choose Sleep at the rig | The selected ending and its first objective |

The clock advances only through playtest actions. Try advancing one day and saving the project. Reopen it, choose **Story → Playtest**, and advance another day. The scene still waits for you to sleep. Set the delay to zero to test immediately.

- **Play** previews one scene. **Play all** runs the three scenes consecutively. Both leave the mission alone. Pausing ends continuous play. Press **Play** to continue the current scene or **Play all** to start over.
- **Skip scene** commits the scene just like watching through the end. **Cancel scene** returns to the previous interaction. Escape closes Story. If the tab goes into the background during a playtest scene, the interrupted scene rolls back.
- Editing the reveal or delay, importing a story or restarting the playtest resets the checkpoint. Normal map Undo and Redo work after you return to the map.
- The mission uses simulated interactions. Reaching the objective ends the rehearsal. The editor does not run a game or install a mod.

## Make a different cut

1. Capture views of your own terrain under **Shots**. Play the camera path there to check it.
2. In **Story**, choose **01 The find**. Select **Relic** and click **+ Shot**. Change the new shot's view to **Map flyover**, set its length, then click **Earlier** to open with an establishing shot.
3. Enter a caption such as “Six miles east of the rig.” The story caption takes precedence over the map's captions. Each map shot plays the entire camera sequence once, scaled to fit its length.
4. Select a shot that should change between endings. Check **Use the ending’s radio line** and write a different line for each reveal. **Reveal** and **Aftermath** use the current branch's artwork. The other views are shared.
5. Use **Play all** to check the cut. **Record scene** saves the current scene. **Record all** joins all three without waiting for mission actions. Leave the window visible until the WebM downloads. Recordings are silent, 1280 × 720, with a target of 24 frames per second. Performance depends on the browser. Close the recording window to cancel.

### Files and limits

**Save project** in Story keeps terrain, models, map camera keys, both story branches and the most recent completed checkpoint in a Midgard-5 project. The Christmas preview cannot read this format. Keep separate copies of older work. Opening or previewing the sample without making changes leaves map-only projects on Midgard-4. The map editor keeps one local recovery slot, so download project files to keep separate playthroughs.

**Export story** creates a lightweight Midgard-Story-1 JSON file. It includes both sets of radio lines and objectives. **Import story** applies those settings and scenes to the current map and starts a new playtest. The receiving map supplies its own camera track. Imported story files are limited to 256 KB.

Each of the three scenes holds 1 to 24 shots of 0.25 to 60 seconds each. One scene or recording can run for up to 120 seconds. If the combined story runs longer, record each scene separately. The delay is a whole number of hours from 0 through 720. The current version uses illustrated sets and a fixed sequence of three interactions. Custom actors, audio tracks and native game triggers are outside this build.

## Run the checks

Follow the development setup in the README. Run these commands from the source directory.

```sh
node --test
node tools/build.cjs
node tools/story.cjs
node tools/story.cjs dist/Midgard-Island-Studio-0.5.0-rc.1.html
node tools/video.cjs index.html invasion.webm --story
node tools/video.cjs index.html supernatural.webm --story --supernatural
```

The browser tests use an isolated profile. Each video check records and decodes a full sequence in real time.
