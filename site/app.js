// Product switch, feature tabs, and the Download, Install and Mods panels.
const root = document.documentElement;
const stage = document.querySelector(".stage");
const player = document.getElementById("player");
const video = player.querySelector("video");
const caption = player.querySelector("figcaption");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

const PRODUCTS = ["toko", "toko-el"];
const ARCHS = ["x64", "x64 and arm64", "arm64", ""];

if (reducedMotion.matches) {
  video.autoplay = false;
  video.pause();
}

function activeTab() {
  return document.querySelector(`.tablist[data-for="${root.dataset.product}"] [aria-selected="true"]`);
}

function showVideo(tab) {
  const base = tab.dataset.video;
  if (video.getAttribute("src") !== `${base}.mp4`) {
    video.poster = `${base}.jpg`;
    video.src = `${base}.mp4`;
  }
  video.setAttribute("aria-label", tab.dataset.alt);
  caption.innerHTML = tab.querySelector(".tab-caption").innerHTML;
  player.setAttribute("aria-labelledby", tab.id);
  if (!reducedMotion.matches) video.play().catch(() => {});
}

function showPanel(name) {
  stage.dataset.view = name ? "panel" : "player";
  for (const panel of stage.querySelectorAll(".panel")) panel.hidden = panel.id !== name;
  for (const button of document.querySelectorAll("[data-panel]")) {
    button.setAttribute("aria-expanded", String(button.dataset.panel === name));
  }
  if (name) {
    video.pause();
    if (name === "download") loadRelease();
    if (name === "mods") {
      loadMods();
      document.getElementById("mods").scrollIntoView({ block: "nearest" });
    }
  } else {
    showVideo(activeTab());
  }
}

function selectTab(tab) {
  for (const other of tab.parentElement.querySelectorAll('[role="tab"]')) {
    const selected = other === tab;
    other.setAttribute("aria-selected", String(selected));
    other.tabIndex = selected ? 0 : -1;
  }
  showPanel(null);
}

function setProduct() {
  const name = location.hash.slice(1);
  root.dataset.product = PRODUCTS.includes(name) ? name : "toko";
  for (const button of document.querySelectorAll(".switch button")) {
    button.setAttribute("aria-pressed", String(button.dataset.product === root.dataset.product));
  }
  // #download (link of the release notes) and #mods (link of the header) open a panel of Toko.
  showPanel(["download", "mods"].includes(name) ? name : null);
}

document.querySelector(".switch").addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (button) location.hash = button.dataset.product;
});
addEventListener("hashchange", setProduct);
// The hash does not change at a second click on the Mods link after Close.
document.querySelector('a[href="#mods"]').addEventListener("click", () => {
  if (location.hash === "#mods") showPanel("mods");
});

for (const list of document.querySelectorAll('[role="tablist"]')) {
  list.addEventListener("click", (event) => {
    const tab = event.target.closest('[role="tab"]');
    if (tab) selectTab(tab);
  });
  list.addEventListener("keydown", (event) => {
    const tabs = [...list.querySelectorAll('[role="tab"]')];
    const index = tabs.indexOf(document.activeElement);
    const next = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: tabs.length - 1 }[event.key];
    if (index < 0 || next === undefined) return;
    event.preventDefault();
    const tab = tabs[(next + tabs.length) % tabs.length];
    tab.focus();
    selectTab(tab);
  });
}

for (const button of document.querySelectorAll("[data-panel]")) {
  button.addEventListener("click", () => {
    showPanel(button.getAttribute("aria-expanded") === "true" ? null : button.dataset.panel);
  });
}
for (const button of document.querySelectorAll("[data-close]")) {
  button.addEventListener("click", () => showPanel(null));
}

// Theme button: the first theme follows the system, a click saves a choice.
const themeButton = document.querySelector(".theme");
const systemDark = matchMedia("(prefers-color-scheme: dark)");

function isDark() {
  return (root.dataset.theme || (systemDark.matches ? "dark" : "light")) === "dark";
}

function labelThemeButton() {
  const label = isDark() ? "Light mode" : "Dark mode";
  themeButton.title = label;
  themeButton.setAttribute("aria-label", label);
}

themeButton.addEventListener("click", () => {
  root.dataset.theme = isDark() ? "light" : "dark";
  try {
    localStorage.setItem("theme", root.dataset.theme);
  } catch {
    // No storage (private mode): the choice lasts until the page closes.
  }
  labelThemeButton();
});
systemDark.addEventListener("change", labelThemeButton);
labelThemeButton();

// Copy the install commands.
const copy = document.querySelector(".copy");
copy.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(document.getElementById("install-commands").textContent);
  } catch {
    return;
  }
  copy.classList.add("done");
  copy.title = "Copied";
  copy.setAttribute("aria-label", "Copied");
  setTimeout(() => {
    copy.classList.remove("done");
    copy.title = "Copy";
    copy.setAttribute("aria-label", "Copy");
  }, 2000);
});

// Download panel: the packages of the latest release, by system.
const FORMATS = [
  [".deb", "Linux"], [".rpm", "Linux"], [".AppImage", "Linux"],
  [".dmg", "macOS"], [".exe", "Windows"], [".msi", "Windows"],
];
const ICON = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/></svg>';

function visitorSystem() {
  const platform = `${navigator.userAgentData?.platform || ""} ${navigator.platform} ${navigator.userAgent}`;
  if (/Win/i.test(platform)) return "Windows";
  if (/Mac|iPhone|iPad/i.test(platform)) return "macOS";
  return "Linux";
}

function architecture(name) {
  if (/universal/i.test(name)) return "x64 and arm64";
  if (/aarch64|arm64/i.test(name)) return "arm64";
  if (/x86_64|amd64|x64/i.test(name)) return "x64";
  return "";
}

function megabytes(bytes) {
  return `${(bytes / 1048576).toFixed(1)} MB`;
}

let releaseLoaded = false;
async function loadRelease() {
  if (releaseLoaded) return;
  releaseLoaded = true;
  const panel = document.getElementById("download");
  const status = panel.querySelector(".status");
  try {
    const response = await fetch("https://api.github.com/repos/donovan-ratefison/toko/releases/latest");
    if (!response.ok) throw new Error(String(response.status));
    const release = await response.json();
    const groups = { Linux: [], macOS: [], Windows: [] };
    for (const asset of release.assets) {
      const format = FORMATS.find(([extension]) => asset.name.endsWith(extension));
      if (format) groups[format[1]].push({ ...asset, format: format[0], arch: architecture(asset.name) });
    }
    const order = [visitorSystem(), ...Object.keys(groups)].filter((system, i, all) => all.indexOf(system) === i);
    const formatOrder = FORMATS.map(([extension]) => extension);
    const html = order.filter((system) => groups[system].length).map((system, i) => {
      const items = groups[system]
        .sort((a, b) => ARCHS.indexOf(a.arch) - ARCHS.indexOf(b.arch) || formatOrder.indexOf(a.format) - formatOrder.indexOf(b.format))
        .map((asset) => `<li><a class="asset" href="${asset.browser_download_url.replace(/"/g, "%22")}">${ICON}<span class="format">${asset.format}</span><span>${asset.arch}</span><span class="meta">${megabytes(asset.size)}</span></a></li>`)
        .join("");
      const mark = i === 0 && system === visitorSystem() ? " <small>Your system</small>" : "";
      return `<section class="system"><h3>${system}${mark}</h3><ul>${items}</ul></section>`;
    }).join("");
    if (!html) throw new Error("no package");
    panel.querySelector(".version").textContent = release.tag_name;
    panel.querySelector(".systems").innerHTML = html;
    status.hidden = true;
  } catch {
    releaseLoaded = false;
    status.textContent = "No package to show here yet. Get Toko from the releases page.";
  }
}

// Mods panel: one card per mod of mods/catalog.json (built by scripts/pack-mods.mjs).
// The DOM is built with textContent: no text of the catalog goes through innerHTML.
const KINDS = { view: "View", overlay: "Overlay", skin: "Skin", window: "Window", card: "Card" };
const PERMISSIONS = {
  read: "Reads your boards, cards and threads",
  write: "Creates cards and sends to agents",
  network: "Uses the internet",
};

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function modCard(mod) {
  const kind = KINDS[mod.kind] || mod.kind;
  const card = element("li", "mod");
  if (mod.preview) {
    const image = element("img", "preview");
    image.src = `mods/${mod.preview}`;
    image.alt = `Preview of ${mod.name}`;
    image.setAttribute("loading", "lazy");
    image.width = 1200;
    image.height = 750;
    card.append(image);
  } else {
    const empty = element("div", "preview", kind);
    empty.setAttribute("aria-hidden", "true");
    card.append(empty);
  }

  const body = element("div", "mod-body");
  const head = element("div", "mod-head");
  const title = element("h3", null, mod.name);
  if (mod.version) title.append(" ", element("small", null, mod.version));
  head.append(title, element("span", "kind", kind));
  body.append(head);
  if (mod.description) body.append(element("p", "description", mod.description));

  const permissions = element("ul", "permissions");
  permissions.setAttribute("aria-label", "Permissions");
  const words = (mod.permissions || []).map((name) => PERMISSIONS[name] || name);
  for (const text of words.length ? words : ["Needs no permission"]) permissions.append(element("li", null, text));
  body.append(permissions);

  const actions = element("div", "actions");
  const open = element("a", "button primary", "Open in Toko");
  open.href = `toko://mod/install?id=${encodeURIComponent(mod.id)}`;
  const download = element("a", "button", "Download");
  download.href = `mods/${mod.bundle}`;
  download.download = mod.bundle;
  actions.append(open, download);
  body.append(actions);
  card.append(body);
  return card;
}

let modsLoaded = false;
async function loadMods() {
  if (modsLoaded) return;
  modsLoaded = true;
  const panel = document.getElementById("mods");
  const status = panel.querySelector(".status");
  try {
    const response = await fetch("mods/catalog.json");
    if (!response.ok) throw new Error(String(response.status));
    const catalog = await response.json();
    if (!Array.isArray(catalog.mods) || !catalog.mods.length) throw new Error("no mod");
    panel.querySelector(".mods").replaceChildren(...catalog.mods.map(modCard));
    panel.querySelector(".note").hidden = false;
    status.hidden = true;
  } catch {
    modsLoaded = false;
    status.textContent = "The mod catalog is not available.";
  }
}

setProduct();
