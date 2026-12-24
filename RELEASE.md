# Midgard v0.5 — Christmas Early Access Story Director Update

Merry Christmas! A diver recovers a brass ring from a wreck. Back at the rig, the last piece fits into the display case. Watch the cabin window when the diver wakes up.

**[Download the standalone editor](https://github.com/TranquilONE17/Midgard/releases/download/v0.5.0-rc.1/Midgard-Island-Studio-0.5.0-rc.1.html)** · [Watch both cutscenes](https://github.com/TranquilONE17/Midgard/releases/tag/v0.5.0-rc.1) · [Download the source ZIP](https://github.com/TranquilONE17/Midgard/releases/download/v0.5.0-rc.1/Midgard-0.5.0-rc.1-source.zip)

## Try The Abyssal Signal

1. Open the downloaded HTML file in desktop Chrome with WebGL 2 enabled. The editor runs locally.
2. Open **Story** and choose **Play all**. The three illustrated scenes run for 37 seconds.
3. Choose **03 The wake-up**, scrub to 12 seconds and change **Reveal** to compare the endings.
4. Choose **Playtest** to take the relic, surface and place it in the case. Advance the clock by 48 game hours, then choose **Sleep at the rig**. The scene waits for that last action.

| Ending | Cutscene download | First objective |
| --- | --- | --- |
| Invasion | [Invasion WebM](https://github.com/TranquilONE17/Midgard/releases/download/v0.5.0-rc.1/Abyssal-Signal-Invasion.webm) | Reach the breaker panel. |
| Supernatural | [Supernatural WebM](https://github.com/TranquilONE17/Midgard/releases/download/v0.5.0-rc.1/Abyssal-Signal-Supernatural.webm) | Check the corridor camera. |

Both videos are silent 1280 × 720 recordings with captions. They show the same discovery and two different endings.

## Direct your own cut

- Choose a shot, change its view and duration, move it earlier or later, and write a caption. Set a different radio line and objective for each ending.
- Select **Map flyover** to play your island’s camera path inside a shot.
- Use **Record scene** or **Record all** to save a silent WebM. Keep the window visible. Recordings have a two-minute limit.
- **Export story** saves the script as JSON. **Save project** also keeps the map, camera path and last completed playtest checkpoint.

## Compatibility and testing

Save a separate copy before editing an older map. Projects with stories use Midgard-5, which the [v0.4 preview](https://github.com/TranquilONE17/Midgard/releases/tag/v0.4.0-rc.1) cannot open. This build also reads Midgard-1, Midgard-2 and Midgard-4. Version 0.3 projects remain unsupported.

This is an independent editor. Playtest simulates mission events in Midgard. Native game integration, voice tracks and custom character animation are outside this preview.

The Windows checks covered 57 automated tests, desktop Chrome editing and playback, both endings, interrupted scenes, project recovery, exports and video decoding. See the [story guide](docs/STORY.md) for details.

If something goes wrong, please [open an issue](https://github.com/TranquilONE17/Midgard/issues) with your browser version, what you tried and what happened.
