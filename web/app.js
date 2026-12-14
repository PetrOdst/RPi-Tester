const byId = (id) => document.getElementById(id);
const application = document.querySelector("main");
const tapeScreens = () => document.querySelectorAll("#operation, #inventory, #hardware, .rail, .stop-zone");
const keepPanels = (node) => node.classList.contains("stop-zone") || node.classList.contains("rail");
let activeMode = "menu";
window.isStageMode = () => activeMode === "stage";
function showFixedPanels() { tapeScreens().forEach((node) => { node.hidden = !keepPanels(node); }); }

function showStageMenu() {
  activeMode = "stage";
  application.classList.add("running");
  byId("mode-select").hidden = true;
  byId("stage-menu").hidden = false;
  byId("stage").hidden = true;
  byId("stage-drive").hidden = true;
  showFixedPanels();
}

function showMode(mode) {
  activeMode = mode;
  application.classList.add("running");
  byId("mode-select").hidden = true;
  byId("stage-menu").hidden = true;
  byId("stage-drive").hidden = true;
  tapeScreens().forEach((node) => { node.hidden = keepPanels(node) ? false : mode !== "tape"; });
  byId("stage").hidden = mode !== "stage";
  if (mode === "tape") openScreen("operation");
  if (mode === "stage") window.renderStage?.();
}

byId("choose-tape").addEventListener("click", () => showMode("tape"));
byId("choose-stage").addEventListener("click", showStageMenu);
byId("choose-stage-drive").addEventListener("click", () => window.showStageDrive?.());
byId("choose-stage-test").addEventListener("click", () => showMode("stage"));
byId("stage-mode").addEventListener("click", () => showMode("stage"));
byId("mode-menu").addEventListener("click", () => {
  activeMode = "menu";
  application.classList.remove("running");
  byId("mode-select").hidden = false;
  byId("stage-menu").hidden = true;
  byId("stage").hidden = true;
  byId("stage-drive").hidden = true;
  showFixedPanels();
});

// The right rail is shared by Tape Drive and Stage, but its Ovládání screen
// has a different implementation in each mode. Controller/input screens stay
// independent so their settings can diverge later without changing navigation.
window.routeNavigation = function routeNavigation(screen) {
  if (activeMode !== "stage") return false;

  byId("stage").hidden = true;
  byId("stage-menu").hidden = true;
  byId("stage-drive").hidden = true;

  if (screen === "operation") {
    byId("stage-drive").hidden = false;
    showFixedPanels();
    document.querySelectorAll(".rail [data-screen]").forEach((button) => {
      button.setAttribute("aria-pressed", button.dataset.screen === "operation");
    });
    return true;
  }
  return false;
};

window.updateStageLimitState = function updateStageLimitState(state) {
  if (!state?.limits) return;
  const limits = new Map(state.limits.map((limit, index) => [limit.position || (index === 0 ? "Left" : "Right"), limit]));
  for (const [position, id] of [["Left", "stage-limit-left"], ["Right", "stage-limit-right"]]) {
    const limit = limits.get(position);
    const output = byId(id);
    if (!output || !limit) continue;
    const label = `${position.toUpperCase()} LIMIT`;
    const status = limit.level === null ? "UNAVAILABLE" : limit.active ? "ACTIVE" : "CLEAR";
    output.textContent = `${label} · ${status}`;
    output.classList.toggle("active", limit.active === true);
    output.dataset.state = status.toLowerCase();
  }
};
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

const stageDriveState = {position: 0, max: 153, moving: 0, timer: null};

function renderStageDrive() {
  const position = Math.max(0, Math.min(stageDriveState.max, stageDriveState.position));
  stageDriveState.position = position;
  byId("stage-position").textContent = `${position.toFixed(0)} steps`;
}

function updateStageMotorState(motor) {
  if (!motor) return;
  if (Number.isFinite(motor.position)) {
    stageDriveState.position = motor.position;
    byId("stage-position").textContent = `${motor.position.toFixed(0)} steps`;
  }
  const status = byId("stage-drive-status");
  if (status) status.textContent = motor.error || (motor.engaged ? "ENGAGED" : "DISENGAGED");
}

window.updateStageMotorState = updateStageMotorState;

window.stageDriveAction = async function stageDriveAction(action, values = {}) {
  const response = await fetch("/api/hardware", {
    method: "POST",
    headers: {"Content-Type": "application/json"},
    body: JSON.stringify({action, ...values}),
  });
  const state = await response.json();
  if (!response.ok) throw Error(state.error || "Pohyb se nepodařilo spustit.");
  window.updateStageLimitState?.(state);
  updateStageMotorState(state.stage_motor);
  return state;
};

window.showStageDrive = function showStageDrive() {
  application.classList.add("running");
  byId("mode-select").hidden = true;
  byId("stage-menu").hidden = true;
  byId("stage").hidden = true;
  byId("stage-drive").hidden = false;
  showFixedPanels();
  renderStageDrive();
};

byId("stage-drive-left").addEventListener("click", () => window.stageDriveAction("stage_move", {direction: -1}).catch((error) => {
  byId("stage-drive-status").textContent = error.message;
}));
byId("stage-drive-right").addEventListener("click", () => window.stageDriveAction("stage_move", {direction: 1}).catch((error) => {
  byId("stage-drive-status").textContent = error.message;
}));
byId("stage-drive-pause").addEventListener("click", () => window.stageDriveAction("stage_pause").catch((error) => {
  byId("stage-drive-status").textContent = error.message;
}));
byId("stage-drive-zero").addEventListener("click", () => {
  byId("stage-drive-status").textContent = "ZERO zatím není podporováno bez referenční sekvence.";
});
