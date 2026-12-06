// Packs each mod of a folder for the website: one <id>.tokomod per mod and catalog.json.
// Usage: node scripts/pack-mods.mjs <examples dir> <out dir>
// A .tokomod has the format of pack in src-tauri/src/mods.rs: {"id","files":[{"path","data"}]}.
import { Buffer } from "node:buffer";
import console from "node:console";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import process from "node:process";

const MAX_BUNDLE_BYTES = 20 * 1024 * 1024; // MAX_BUNDLE_BYTES in src-tauri/src/mods.rs
const ID = /^[a-z0-9][a-z0-9-]{0,63}$/;
const KINDS = ["view", "overlay", "skin", "window", "card"];
const PERMISSIONS = ["read", "write", "network"];
const SKIPPED_DIRS = ["node_modules", ".git"];
const SKIPPED_ROOT_FILES = ["AGENTS.md", "CLAUDE.md"];

function fail(message) {
  console.error(message);
  process.exit(1);
}

// The regular files of the mod, recursive. Symbolic links are neither files nor folders here.
function files(dir, prefix = "") {
  const found = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = prefix + entry.name;
    if (entry.isDirectory() && !SKIPPED_DIRS.includes(entry.name)) {
      found.push(...files(join(dir, entry.name), `${path}/`));
    } else if (entry.isFile() && !(prefix === "" && SKIPPED_ROOT_FILES.includes(entry.name))) {
      found.push(path);
    }
  }
  return found;
}

function readManifest(id, dir) {
  let manifest;
  try {
    manifest = JSON.parse(readFileSync(join(dir, "mod.json"), "utf8"));
  } catch (error) {
    fail(`The file mod.json of the mod ${id} is not valid: ${error.message}`);
  }
  if (typeof manifest !== "object" || manifest === null) fail(`The file mod.json of the mod ${id} is not a JSON object.`);
  const text = (key, required) => {
    const value = manifest[key] ?? (required ? undefined : "");
    if (typeof value !== "string" || (required && !value)) fail(`The mod ${id} needs a text "${key}" in mod.json.`);
    return value;
  };
  const kind = text("kind", true);
  if (!KINDS.includes(kind)) fail(`The kind "${kind}" of the mod ${id} is not supported.`);
  const permissions = manifest.permissions ?? [];
  if (!Array.isArray(permissions) || !permissions.every((p) => PERMISSIONS.includes(p))) {
    fail(`The permissions of the mod ${id} are not valid.`);
  }
  return { name: text("name", true), version: text("version"), kind, description: text("description"), permissions };
}

function pack(id, dir) {
  let total = 0;
  const bundled = files(dir).map((path) => {
    const data = readFileSync(join(dir, path));
    total += data.length;
    if (total > MAX_BUNDLE_BYTES) fail(`The mod ${id} is larger than 20 MB.`);
    return { path, data: data.toString("base64") };
  });
  // Byte order of the paths, as the sort of Rust strings.
  bundled.sort((a, b) => Buffer.compare(Buffer.from(a.path), Buffer.from(b.path)));
  return JSON.stringify({ id, files: bundled });
}

const [source, out] = process.argv.slice(2);
if (!source || !out) fail("Usage: node scripts/pack-mods.mjs <examples dir> <out dir>");
mkdirSync(out, { recursive: true });

const mods = [];
for (const entry of readdirSync(source, { withFileTypes: true })) {
  const dir = join(source, entry.name);
  if (!entry.isDirectory() || !existsSync(join(dir, "mod.json"))) continue;
  const id = entry.name;
  if (!ID.test(id)) fail(`The mod id ${id} is not valid: use 1 to 64 characters, a-z, 0-9 and -, and start with a letter or a digit.`);
  const manifest = readManifest(id, dir);
  const bundle = pack(id, dir);
  writeFileSync(join(out, `${id}.tokomod`), bundle);
  let preview = null;
  if (existsSync(join(dir, "preview.png")) && statSync(join(dir, "preview.png")).isFile()) {
    preview = `${id}.png`;
    copyFileSync(join(dir, "preview.png"), join(out, preview));
  }
  mods.push({
    id,
    ...manifest,
    bundle: `${id}.tokomod`,
    sha256: createHash("sha256").update(bundle).digest("hex"),
    size: Buffer.byteLength(bundle),
    preview,
  });
}
// The mods with a preview come first in the gallery, then by name.
mods.sort((a, b) => (a.preview === null) - (b.preview === null) || a.name.localeCompare(b.name, "en"));
writeFileSync(join(out, "catalog.json"), `${JSON.stringify({ format: 1, mods }, null, 2)}\n`);
console.log(`Packed ${mods.length} mods in ${out}`);
