const fs = require("fs");
const path = require("path");

const OUT_DIR = path.join(__dirname, "..", "assets", "zones");
const DATA_FILE = path.join(__dirname, "..", "data", "zones.js");
const BASE = "https://allthingsalbion.com/maps";

async function download(id, attempt = 1) {
  const dest = path.join(OUT_DIR, `${id}.webp`);
  if (fs.existsSync(dest) && fs.statSync(dest).size > 1000) return true;
  try {
    const res = await fetch(`${BASE}/${id}.webp`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buffer = Buffer.from(await res.arrayBuffer());
    if (buffer.length < 1000) throw new Error(`tiny file (${buffer.length} bytes)`);
    fs.writeFileSync(dest, buffer);
    return true;
  } catch (error) {
    if (attempt < 3) {
      await new Promise((resolve) => setTimeout(resolve, 400 * attempt));
      return download(id, attempt + 1);
    }
    console.error(`  failed ${id}: ${error.message}`);
    return false;
  }
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });

  const raw = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "zone-meta.json"), "utf8"));
  const zones = raw
    .filter((zone) => /^\d{4}$/.test(zone.id))
    .map((zone) => ({
      id: zone.id,
      name: zone.name,
      tier: zone.tier,
      band: zone.band,
      quality: zone.quality || null,
      continent: zone.continent,
      image: `assets/zones/${zone.id}.webp`,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "en"));

  console.log(`Downloading ${zones.length} zone maps to ${OUT_DIR}…`);
  const queue = [...zones];
  let done = 0;
  const workers = Array.from({ length: 10 }, async () => {
    while (queue.length) {
      const zone = queue.shift();
      const ok = await download(zone.id);
      if (ok) {
        done += 1;
        if (done % 50 === 0) console.log(`  ${done}/${zones.length}`);
      }
    }
  });
  await Promise.all(workers);

  const missing = zones.filter((zone) => !fs.existsSync(path.join(OUT_DIR, `${zone.id}.webp`)));
  if (missing.length) {
    console.error(`Missing ${missing.length} zone maps: ${missing.map((z) => z.id).join(", ")}`);
    process.exitCode = 1;
  }

  const payload = `window.ALBION_ZONES = ${JSON.stringify(zones, null, 1)};\n`;
  fs.writeFileSync(DATA_FILE, payload);
  const total = zones.reduce((sum, zone) => {
    const file = path.join(OUT_DIR, `${zone.id}.webp`);
    return sum + (fs.existsSync(file) ? fs.statSync(file).size : 0);
  }, 0);
  console.log(
    `Wrote ${path.relative(process.cwd(), DATA_FILE)} (${zones.length} zones, ${(
      total / 1048576
    ).toFixed(1)} MB of map art)`
  );
}

main();
