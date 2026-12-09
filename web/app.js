const byId = (id) => document.getElementById(id);
const application = document.querySelector("main");
const tapeScreens = () => document.querySelectorAll("#operation, #inventory, #hardware, .rail, .stop-zone");

function showMode(mode) {
  application.classList.add("running");
  byId("mode-select").hidden = true;
  tapeScreens().forEach((node) => { node.hidden = node.classList.contains("stop-zone") || node.classList.contains("rail") ? false : mode !== "tape"; });
  byId("stage").hidden = mode !== "stage";
  if (mode === "tape") openScreen("operation");
  if (mode === "stage") window.renderStage?.();
}

byId("choose-tape").addEventListener("click", () => showMode("tape"));
byId("choose-stage").addEventListener("click", () => showMode("stage"));
byId("mode-menu").addEventListener("click", () => {
  application.classList.remove("running");
  byId("mode-select").hidden = false;
  byId("stage").hidden = true;
  tapeScreens().forEach((node) => { node.hidden = node.classList.contains("rail") ? false : true; });
});
const panel = byId("drives");
const refresh = byId("refresh");
const pageSize = 3;
let page = 0;
let devices = [];

function text(tag, value) {
  const node = document.createElement(tag);
  node.textContent = value;
  return node;
}

function render() {
  const pages = Math.ceil(devices.length / pageSize);
  panel.replaceChildren();
  byId("count").textContent = `Nalezeno: ${devices.length}`;
  byId("pager").hidden = pages <= 1;
  byId("page").textContent = `${page + 1} / ${pages}`;
  byId("previous").disabled = page === 0;
  byId("next").disabled = page >= pages - 1;
  if (!devices.length) panel.append(text("p", "Linux zatím nevidí žádnou páskovou jednotku."));
  for (const drive of devices.slice(page * pageSize, (page + 1) * pageSize)) {
    const row = text("article", "");
    row.className = "drive";
    row.append(text("strong", [drive.name, drive.vendor, drive.model].filter(Boolean).join(" · ")),
      text("small", `${drive.device} · ${drive.available ? "uzel dostupný" : "uzel chybí"}${drive.revision ? " · FW " + drive.revision : ""}`));
    panel.append(row);
  }
}

async function scan() {
  refresh.disabled = true;
  try {
    const response = await fetch("/api/state");
    if (!response.ok) throw new Error();
    ({drives: devices} = await response.json());
    page = 0;
    render();
  } catch {
    byId("count").textContent = "Služba nedostupná";
  } finally {
    refresh.disabled = false;
  }
}

byId("previous").addEventListener("click", () => { page -= 1; render(); });
byId("next").addEventListener("click", () => { page += 1; render(); });
refresh.addEventListener("click", scan);
scan();
