"use strict";

// Exercise the public editor controls and downloaded data in an isolated Chrome
// profile. Pass a standalone HTML as the first argument to check the built copy.
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright");

async function main() {
  const browser = await chromium.launch({
    channel: "chrome", headless: true, args: ["--disable-gpu", "--disable-crashpad-for-testing"]
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
    page.setDefaultTimeout(12000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("dialog", async dialog => {
      if (dialog.type() !== "confirm") errors.push(dialog.message());
      await dialog.accept();
    });
    const el = selector => page.locator(selector);
    const click = selector => el(selector).click();
    const edit = async (selector, value) => {
      await el(selector).fill(value);
      await el(selector).blur();
    };
    const upload = (selector, data) => el(selector).setInputFiles({
      name: "story-check.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(data))
    });
    async function download(selector) {
      const [file] = await Promise.all([page.waitForEvent("download"), click(selector)]);
      const data = await fs.readFile(await file.path(), "utf8");
      await file.delete();
      return JSON.parse(data);
    }
    const story = () => download("#storyExport");
    const save = () => download("#save");
    const phase = name => el('#mission[data-phase="' + name + '"]').waitFor({ state: "visible" });
    const act = async (event, expected) => {
      await click('[data-event="' + event + '"]');
      await phase(expected);
    };
    const canSleep = async () => {
      const sleep = el('[data-event="sleep"]');
      return await sleep.isVisible() && await sleep.isEnabled();
    };
    const file = process.argv[2] || path.resolve(__dirname, "../index.html");
    await page.goto(pathToFileURL(path.resolve(file)).href);
    assert.equal(await el("#fatal").isVisible(), false, await el("#fatal").textContent());
    await edit("#name", "North channel");
    const baseline = await save();
    assert.equal(baseline.format, "Midgard-4");
    await click("#storyOpen");
    await el("#director[open]").waitFor();
    const demo = await story();
    assert.equal(demo.format, "Midgard-Story-1");
    await el("#storyScene").selectOption("wake");
    const lastFrame = async () => {
      await el("#storyTime").press("End");
      return el("#storyCanvas").screenshot();
    };
    const firstEnding = await lastFrame();
    await el("#storyBranch").selectOption("supernatural");
    assert.ok(!firstEnding.equals(await lastFrame()), "Both endings rendered the same frame");
    await el("#storyTime").press("Home");
    await click("#storyPlay");
    await page.waitForFunction(() => document.querySelector("#storyTime").valueAsNumber > 0.07);
    await click("#storyPlay");
    await el("#storyScene").selectOption("find");
    await edit("#storyTitle", "Lights below the shoal");
    await edit("#storyDelay", "49");
    await edit("#storyRadio", "Who left that light on?");
    await edit("#storyObjective", "Check the floodlight.");
    const shots = el("#storyList button");
    await shots.first().click();
    await click("#storyAdd");
    assert.equal(await shots.count(), demo.scenes.find.length + 1);
    await click("#storyUseRadio");
    await click("#storyLater");
    assert.equal((await story()).scenes.find[2].caption, "{radio}");
    await click("#storyEarlier");
    await click("#storyRemove");
    assert.equal(await shots.count(), demo.scenes.find.length);
    await shots.first().click();
    const closeup = await el("#storyCanvas").screenshot();
    await el("#storyVisual").selectOption("island");
    assert.ok(!closeup.equals(await el("#storyCanvas").screenshot()), "Map shot did not replace the ring");
    await edit("#storySeconds", "2.5");
    await edit("#storyCaption", "Beacon <em>seven</em> is lit.");
    const authored = await story();
    assert.equal(authored.title, "Lights below the shoal");
    assert.equal(authored.branch, "supernatural");
    assert.equal(authored.delay, 49);
    assert.deepEqual(authored.radio, { ...demo.radio, supernatural: "Who left that light on?" });
    assert.deepEqual(authored.objectives, { ...demo.objectives, supernatural: "Check the floodlight." });
    assert.deepEqual(authored.scenes.find[0], {
      visual: "island", seconds: 2.5, caption: "Beacon <em>seven</em> is lit."
    });
    assert.deepEqual(authored.scenes.case, demo.scenes.case);
    assert.deepEqual(authored.scenes.wake, demo.scenes.wake);
    await upload("#storyFile", { ...authored, scenes: { ...authored.scenes, wake: [] } });
    await el("#storyStatus").filter({ hasText: /unchanged/i }).waitFor();
    assert.deepEqual(await story(), authored, "Invalid story import modified the open story");
    console.log("PASS  Preview, distinct endings, shot editing, export and invalid import");

    await click("#testMode");
    await phase("wreck");
    await act("pickup", "submerged");
    await act("surface", "find");
    await act("skip", "rig");
    await act("place", "case");
    await act("cancel", "rig");
    await act("place", "case");
    await act("skip", "waiting");
    await act("day", "waiting");
    assert.equal(await canSleep(), false);
    const checkpoint = await download("#storySave");
    assert.deepEqual(await download("#storySave"), checkpoint);
    await click("#storyClose");
    const saved = await save();
    assert.deepEqual(saved, checkpoint);
    assert.equal(saved.format, "Midgard-5");
    const { story: savedStory, mission: savedMission, ...map } = saved;
    assert.deepEqual(savedStory, authored);
    assert.deepEqual(savedMission, { phase: "waiting", hours: 24, due: 49 });
    assert.deepEqual({ ...map, format: "Midgard-4" }, baseline, "Story work changed the map or camera track");
    await click("#undo");
    assert.deepEqual((await save()).mission, { phase: "waiting", hours: 0, due: 49 },
      "Repeated saves added undo entries instead of undoing the 24-hour advance");
    await click("#redo");
    assert.deepEqual(await save(), saved);
    await click("#newMap");
    await click("#flat");
    assert.equal((await save()).format, "Midgard-4", "New map inherited another project's story");
    await upload("#openFile", saved);
    await page.waitForFunction(name => document.querySelector("#name").value === name, baseline.name);
    assert.deepEqual(await save(), saved, "Loading changed the story checkpoint");
    await click("#storyOpen");
    await click("#testMode");
    await phase("waiting");
    await act("day", "waiting");
    assert.equal(await canSleep(), false, "48 hours allowed sleep before the 49-hour delay");
    await act("wait", "waiting");
    assert.equal(await canSleep(), true);
    await act("sleep", "wake");
    await page.keyboard.press("Escape");
    await el("#director").waitFor({ state: "hidden" });
    assert.deepEqual((await save()).mission, { phase: "waiting", hours: 49, due: 49 },
      "Closing a cutscene committed a reward or lost its checkpoint");
    await click("#storyOpen");
    await click("#testMode");
    await phase("waiting");
    await act("sleep", "wake");
    await act("skip", "complete");
    assert.ok((await el("#mission").innerText()).includes(authored.objectives.supernatural));
    console.log("PASS  Skip, interruption, project isolation, reload, delay and supernatural ending");

    // Shorten the shots instead of speeding up the browser clock. Exercise the
    // same natural-end callback a user sees for each scene.
    await click("#editMode");
    const quick = structuredClone(demo);
    quick.title = "Dawn patrol";
    quick.delay = 0;
    for (const list of Object.values(quick.scenes)) {
      for (const shot of list) shot.seconds = 0.25;
    }
    await upload("#storyFile", quick);
    await page.waitForFunction(name => document.querySelector("#storyTitle").value === name, quick.title);
    assert.deepEqual(await story(), quick);
    await click("#storyAll");
    await page.waitForFunction(() => document.querySelector("#storyScene").value === "wake" &&
      document.querySelector("#storyPlay").textContent === "Replay");
    assert.equal((await download("#storySave")).mission.phase, "wreck", "Preview granted mission progress");
    await el("#storyScene").selectOption("find");
    await el("#storyVisual").selectOption("island");
    await edit("#storySeconds", "4");
    assert.equal((await story()).scenes.find[0].visual, "island");
    const mapStart = await el("#storyCanvas").screenshot();
    await el("#storyTime").press("PageUp");
    assert.ok(!mapStart.equals(await el("#storyCanvas").screenshot()), "Map flyover failed to move");
    await click("#storyRecord");
    await el("#modal[open] canvas").waitFor();
    await page.keyboard.press("Escape");
    await el("#storyStatus").filter({ hasText: /canceled/i }).waitFor();
    assert.ok(await el("#director").isVisible(), "Canceling the recording dismissed the editor");
    await upload("#storyFile", quick);
    await page.waitForFunction(() => document.querySelector("#storyVisual").value === "ring");
    console.log("PASS  Play all, map camera in a story, and recording cancellation");
    await click("#testMode");
    await phase("wreck");
    await act("pickup", "submerged");
    await act("surface", "rig");
    await act("place", "waiting");
    assert.equal(await canSleep(), true);
    await act("sleep", "complete");
    assert.ok((await el("#mission").innerText()).includes(quick.objectives.invasion));
    await click("#storyClose");
    assert.deepEqual((await save()).mission, { phase: "complete", hours: 0, due: 0 });
    await click("#tour");
    await page.waitForFunction(() => document.querySelector("#scrub").valueAsNumber > 0.05);
    await page.keyboard.press("Escape");
    assert.equal(await el("#sub").isVisible(), false);
    assert.deepEqual(errors, []);
    console.log("PASS  Story import, natural playback, invasion ending and map controls");
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
