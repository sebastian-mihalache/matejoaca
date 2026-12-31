// Admin Materials Library (PDFs, scans, images, text notes uploaded by Admin)
// Stores extracted summaries, key concepts, detected grade, and links to generated competition problems
import fs from "node:fs";
import path from "node:path";

export function ensureMaterialsStore(dataDir) {
  fs.mkdirSync(dataDir, { recursive: true });
  const file = path.join(dataDir, "materials.json");
  if (!fs.existsSync(file)) {
    fs.writeFileSync(file, JSON.stringify({ materials: [] }, null, 2), "utf8");
  }
  return file;
}

export function readMaterials(dataDir) {
  const file = ensureMaterialsStore(dataDir);
  try {
    const data = JSON.parse(fs.readFileSync(file, "utf8"));
    return Array.isArray(data.materials) ? data.materials : [];
  } catch {
    return [];
  }
}

export function writeMaterials(dataDir, materials) {
  const file = ensureMaterialsStore(dataDir);
  fs.writeFileSync(file, JSON.stringify({ materials }, null, 2), "utf8");
}
