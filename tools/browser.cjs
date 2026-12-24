"use strict";

// Run node tools/browser.cjs with Playwright installed. Use --chrome to force
// desktop Chrome. The isolated browser profile and downloads are temporary.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright");

async function main() {
  const chrome = process.argv.includes("--chrome") || !fs.existsSync(chromium.executablePath());
  const browser = await chromium.launch({
    channel: chrome ? "chrome" : undefined, headless: true,
    args: ["--disable-gpu", "--disable-crashpad-for-testing"]
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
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
    const point = async (dx, dy) => {
      const box = await el("#overlay").boundingBox();
      await el("#overlay").click({ position: { x: box.width / 2 + dx, y: box.height / 2 + dy } });
    };
    async function download(selector) {
      const [file] = await Promise.all([page.waitForEvent("download"), click(selector)]);
      const data = await fs.promises.readFile(await file.path(), "utf8");
      await file.delete();
      return data;
    }
    async function exported(selector) {
      await click("#export");
      const data = await download(selector);
      if (await el("#modal").isVisible()) await click("#modal .close");
      return data;
    }
    const save = async () => JSON.parse(await download("#save"));
    const moving = () => page.waitForFunction(() => document.querySelector("#scrub").valueAsNumber > 0.05);

    const file = process.argv.find(arg => arg.endsWith(".html")) || path.resolve(__dirname, "../index.html");
    await page.goto(pathToFileURL(path.resolve(file)).href);
    assert.equal(await el("#fatal").isVisible(), false, await el("#fatal").textContent());
    await click("#tour");
    await moving();
    await page.keyboard.press("Escape");
    await click("#newMap");
    await click("#flat");
    await click("#plan");
    await edit("#name", "Smoke test plateau");
    await click('[data-tool="raise"]');
    await point(-105, -80);
    const raised = await save();
    assert.equal(raised.format, "Midgard-4");
    assert.equal(raised.name, "Smoke test plateau");
    assert.equal(raised.heights.length, 257 * 257);
    assert.ok(raised.heights.some(z => z > 8), "The terrain brush had no effect");
    await click("#undo");
    assert.ok((await save()).heights.every(z => z === 8), "Undo failed to restore the flat map");
    await click("#redo");
    assert.deepEqual((await save()).heights, raised.heights);
    console.log("PASS  Preview, terrain, undo and redo");

    await click('#tabs [data-panel="place"]');
    await click('[data-tool="building"]');
    await point(0, 0);
    await click('[data-tool="road"]');
    await point(-85, 70);
    await point(110, 70);
    await el("#objects").getByText(/building/i).first().click();
    await edit("#field-x", "275");
    const beacon = "v 0 0 0\nv 1 0 0\nv 0 1 0\nv 0 0 2\nf 1 3 2\nf 1 2 4\nf 2 3 4\nf 3 1 4\n";
    await el("#meshFile").setInputFiles({ name: "beacon.obj", mimeType: "text/plain", buffer: Buffer.from(beacon) });
    await el("#assets").getByText(/beacon/i).first().click();
    await point(105, -50);
    await click("#validate");
    await el("#modal[open]").waitFor();
    assert.ok((await el("#body").innerText()).trim(), "Empty validation report");
    await click("#modal .close");
    const layout = JSON.parse(await exported("#layout"));
    assert.equal(layout.schema, "midgard-layout-1");
    assert.deepEqual(layout.objects.map(o => o.kind).sort(), ["building", "mesh", "road"]);
    assert.equal(layout.objects.find(o => o.kind === "building").position[0], 275);
    assert.ok(layout.objects.find(o => o.kind === "road").length > 100);
    const obj = await exported("#obj");
    for (const kind of ["Terrain", "building", "road", "mesh"]) assert.match(obj, new RegExp("^o " + kind, "m"));
    assert.ok(obj.match(/^v /gm).length > 66049 && obj.match(/^f /gm).length > 131072);
    console.log("PASS  Objects, inspector, road, import, map check and geometry exports");

    await click('#tabs [data-panel="shots"]');
    await click("#capture");
    await click("#persp");
    await click("#capture");
    await edit("#shotName", "Beacon");
    await edit("#caption", "Signal acquired");
    await edit("#seconds", "2.5");
    await el("#ease").selectOption("linear");
    await click("#earlier");
    await el("#scrub").press("Home");
    assert.equal(Number(await el("#scrub").inputValue()), 0);
    await click("#play");
    await moving();
    await click("#stop");
    const afterStop = await el("#scrub").inputValue();
    await page.waitForTimeout(200);
    assert.equal(await el("#scrub").inputValue(), afterStop, "Timeline advanced after Stop");
    const saved = await save();
    assert.equal(saved.keys.length, 2);
    assert.equal(saved.keys[0].label, "Beacon");
    assert.equal(saved.keys[0].caption, "Signal acquired");
    assert.equal(saved.keys[0].seconds, 2.5);
    assert.equal(saved.keys[0].ease, "linear");
    assert.notEqual(saved.keys[0].tilt, saved.keys[1].tilt);
    assert.equal(saved.assets[0].faces.length, 4);
    assert.deepEqual(saved.heights, raised.heights);
    await click("#newMap");
    await click("#flat");
    assert.notEqual(await el("#name").inputValue(), saved.name);
    await el("#openFile").setInputFiles({
      name: "roundtrip.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(saved))
    });
    await page.waitForFunction(name => document.querySelector("#name").value === name, saved.name);
    assert.deepEqual(await save(), saved, "Reopening changed the project");
    assert.deepEqual(errors, []);
    console.log("PASS  Shot capture, editing, reorder, playback, stop and project round-trip");

    await el("#name").fill("Inlet survey");
    const [typed]=await Promise.all([page.waitForEvent("download"),page.keyboard.press("Control+s")]);
    const committed=JSON.parse(await fs.promises.readFile(await typed.path(),"utf8"));
    assert.equal(committed.name,"Inlet survey");
    await typed.delete();
    await page.waitForFunction(()=>document.querySelector("#autosave").textContent.startsWith("Autosaved"));
    await page.reload();
    await click("#recover");
    await click("#restore");
    assert.deepEqual(await save(),committed);
    const bad=Buffer.from('{"format":"Midgard-4","heights":[]}');
    await el("#openFile").setInputFiles({name:"broken.json",mimeType:"application/json",buffer:bad});
    await page.waitForFunction(()=>document.querySelector("#status").textContent.includes("unchanged"));
    assert.deepEqual(await save(),committed,"Failed import damaged the open project");
    console.log("PASS  Keyboard save, autosave recovery and invalid import preservation");

    await click("#newMap");await click("#flat");await click("#plan");
    await click('[data-panel="place"]');await click("#snap");
    await click('[data-tool="building"]');await point(6,23);
    await edit("#field-yaw","35");await click("#level");await click("#duplicate");
    let scene=await save();
    assert.equal(scene.objects.length,2);assert.equal(scene.objects[0].yaw,35);
    assert.ok(scene.objects[0].x%25===0 && scene.objects[0].y%25===0);
    await click("#delete");await click("#undo");
    assert.deepEqual((await save()).objects,scene.objects);
    await click('[data-tool="grove"]');await point(-50,-50);
    assert.equal((await save()).objects.filter(obj=>obj.kind==="tree").length,28);
    await click("#trees");assert.equal(await el("#objects").getByText(/tree/i).count(),0);
    await click("#trees");await click("#persp");
    await click("#contours");await click("#grid");await click("#home");
    const png=async()=>{
      await click("#export");
      const [file]=await Promise.all([page.waitForEvent("download"),click("#image")]);
      const d=await fs.promises.readFile(await file.path());await file.delete();
      assert.equal(d.toString("ascii",1,4),"PNG");return d;
    };
    const a=await png(), box=await el("#overlay").boundingBox();
    await page.mouse.move(box.x+300,box.y+250);await page.mouse.down({button:"right"});
    await page.mouse.move(box.x+440,box.y+300,{steps:5});await page.mouse.up({button:"right"});
    const b=await png();
    assert.ok(a.length>10000 && !a.equals(b),"Camera changed without a visible render");
    assert.equal(await el("#fatal").isVisible(),false);
    assert.deepEqual(errors,[]);
    console.log("PASS  Snapping, inspector, duplication, deletion, vegetation, layers, orbit and PNG");
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
