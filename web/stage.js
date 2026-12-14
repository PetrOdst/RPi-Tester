const stageWizard = document.getElementById("wizard");
const stageSteps = ["Stage setup", "Stage type", "Limit switches", "Direction", "Summary"];
const stageState = {step: 0, name: "", type: "", limitMode: "", ls1: null, ls2: null,
  reverse: null, length: "153", saved: false};

function stageText(tag, value) { const node = document.createElement(tag); node.textContent = value; return node; }
function stageButton(label, className = "") { const node = stageText("button", label); node.type = "button"; node.className = className; return node; }
function stageImage() { const node = document.createElement("img"); node.src = "/assets/linear-stage-blueprint.png"; node.alt = "Stage technical blueprint"; node.className = "stage-image"; return node; }
function stageFooter(showBack = true) {
  const node = document.createElement("footer"); node.className = "wizard-footer";
  if (showBack) { const back = stageButton("Back", "secondary-button"); back.addEventListener("click", stageBack); node.append(back); }
  return node;
}
function stageNext() { stageState.step += 1; window.renderStage(); }
function stageBack() { stageState.step = Math.max(0, stageState.step - 1); window.renderStage(); }
function stageConfig() {
  return ["RPi Tester stage configuration", `stage_name=${stageState.name}`, `stage_type=${stageState.type}`,
    `reverse=${stageState.reverse === null ? "skipped" : stageState.reverse}`, `limit_switch_1=${stageState.ls1 || "skipped"}`,
    `limit_switch_2=${stageState.ls2 || "skipped"}`, `real_length_mm=${stageState.length}`].join("\n") + "\n";
}
function downloadStageConfig() {
  const safeName = stageState.name.trim().replace(/[^a-z0-9_-]+/gi, "-").replace(/^-|-$/g, "") || "stage";
  const link = document.createElement("a"); link.href = URL.createObjectURL(new Blob([stageConfig()], {type: "text/plain"}));
  link.download = `${safeName}.txt`; link.click(); URL.revokeObjectURL(link.href);
}
function saveStage() {
  const rows = JSON.parse(localStorage.getItem("stage-results") || "[]");
  rows.push({...stageState, created: new Date().toISOString()});
  localStorage.setItem("stage-results", JSON.stringify(rows));
  stageState.saved = true;
}

function openStageKeyboard(target) {
  const dialog = document.getElementById("text-dialog");
  if (dialog.open) return;
  const value = document.getElementById("text-value");
  const keys = document.getElementById("text-keys");
  const original = target.value;
  value.value = target.value;
  keys.replaceChildren();
  ["1234567890", "QWERTYUIOP", "ASDFGHJKL", "ZXCVBNM-_"].forEach((row) => {
    const line = document.createElement("div"); line.className = "text-key-row";
    [...row].forEach((character) => {
      const key = stageButton(character, "text-key");
      key.addEventListener("click", () => { value.value += character; value.dispatchEvent(new Event("input")); value.focus(); });
      line.append(key);
    });
    keys.append(line);
  });
  const actions = document.createElement("div"); actions.className = "text-key-actions";
  const backspace = stageButton("⌫", "text-key wide");
  backspace.addEventListener("click", () => { value.value = value.value.slice(0, -1); value.dispatchEvent(new Event("input")); value.focus(); });
  const space = stageButton("Mezera", "text-key wider");
  space.addEventListener("click", () => { value.value += " "; value.dispatchEvent(new Event("input")); value.focus(); });
  actions.append(backspace, space); keys.append(actions);
  const sync = (text) => { target.value = text; target.dispatchEvent(new Event("input", {bubbles: true})); };
  const updateTarget = () => sync(value.value);
  value.addEventListener("input", updateTarget);
  document.getElementById("text-clear").onclick = () => { value.value = ""; value.dispatchEvent(new Event("input")); value.focus(); };
  document.getElementById("text-cancel").onclick = () => { sync(original); dialog.close(); };
  document.getElementById("text-save").onclick = () => { sync(value.value); dialog.close(); };
  dialog.addEventListener("close", () => value.removeEventListener("input", updateTarget), {once: true});
  dialog.showModal(); value.focus();
}

function renderStageSetup() {
  const input = document.createElement("input"); input.className = "text-input"; input.type = "text"; input.inputMode = "none"; input.autocomplete = "off";
  input.placeholder = "e.g. 8MT175V-X01"; input.value = stageState.name;
  const next = stageButton("Continue", "primary-button"); next.disabled = !input.value.trim();
  input.addEventListener("input", () => { stageState.name = input.value; next.disabled = !input.value.trim(); });
  input.addEventListener("click", () => openStageKeyboard(input));
  stageWizard.append(input);
  const footer = stageFooter(false); next.addEventListener("click", stageNext); footer.append(next); stageWizard.append(footer);
}
function renderStageType() {
  stageWizard.classList.remove("limits-gif-background");
  stageWizard.append(stageText("h3", "Select device type"));
  const choices = document.createElement("div"); choices.className = "choice-grid";
  for (const [value, label] of [["linear", "Linear stage"], ["rotary", "Rotary stage"], ["iris", "Iris"]]) {
    const item = stageButton("", "choice-card"); const picture = stageImage(); item.append(picture, stageText("strong", label));
    item.addEventListener("click", () => {
      stageState.type = value;
      choices.classList.toggle("linear-expanded", value === "linear");
      choices.querySelectorAll("button").forEach((node) => node.classList.toggle("selected", node === item));
      choices.querySelectorAll(".choice-card").forEach((node) => node.classList.toggle("linear-choice", node === item && value === "linear"));
      choices.querySelectorAll(".stage-image").forEach((node) => { node.src = "/assets/linear-stage-blueprint.png"; node.alt = "Stage technical blueprint"; });
      stageNext();
    }); choices.append(item);
  }
  stageWizard.append(choices, stageFooter());
}
function renderStageLimits() {
  stageWizard.classList.add("limits-gif-background");
  stageWizard.append(stageText("h3", "Limit switches"));
  if (!stageState.limitMode) {
    const answers = document.createElement("div"); answers.className = "answer-grid";
    for (const [value, label] of [["manual", "YES"], ["none", "NO"], ["end", "Stage is at an end position"]]) {
      const item = stageButton(label, "answer-button"); item.addEventListener("click", () => { stageState.limitMode = value; if (value !== "manual") { stageState.ls1 = "skipped"; stageState.ls2 = "skipped"; } window.renderStage(); }); answers.append(item);
    }
    stageWizard.append(answers); return;
  }
  const index = stageState.ls1 === null ? 1 : 2; const side = index === 1 ? "right" : "left";
  stageWizard.append(stageText("h3", `Press limit switch ${index} · ${side} side`));
  const footer = stageFooter(); const pressed = stageButton(`Limit switch ${index} pressed`, "primary-button"); const skip = stageButton("Not responding — Skip", "secondary-button");
  pressed.addEventListener("click", () => { stageState[`ls${index}`] = side; if (index === 1) window.renderStage(); else stageNext(); });
  skip.addEventListener("click", () => { stageState[`ls${index}`] = "skipped"; if (index === 1) window.renderStage(); else stageNext(); }); footer.append(pressed, skip); stageWizard.append(footer);
}
function renderStageDirection() {
  stageWizard.append(stageImage(), stageText("h3", "Verify movement direction"));
  const run = stageButton("▶  Run stage", "run-button");
  run.addEventListener("click", () => { run.disabled = true; }); stageWizard.append(run);
  const choices = document.createElement("div"); choices.className = "answer-grid";
  for (const [value, label] of [[false, "Forward"], [true, "Reverse"]]) { const item = stageButton(label, "answer-button"); item.addEventListener("click", () => { stageState.reverse = value; stageNext(); }); choices.append(item); } stageWizard.append(choices);
  const footer = stageFooter(); const skip = stageButton("Skip direction", "secondary-button"); skip.addEventListener("click", () => { stageState.reverse = null; stageNext(); }); footer.append(skip); stageWizard.append(footer);
}
function renderStageSummary() {
  if (!stageState.saved) saveStage();
  stageWizard.append(stageText("h3", "Test summary"));
  const length = document.createElement("input"); length.className = "text-input compact"; length.type = "number"; length.min = "0"; length.step = "any"; length.value = stageState.length;
  length.addEventListener("input", () => { stageState.length = length.value; }); stageWizard.append(stageText("h3", "Real length"), length);
  const table = document.createElement("dl"); table.className = "summary-grid";
  for (const [label, value] of [["Stage", stageState.name], ["Type", stageState.type], ["Reverse", stageState.reverse === null ? "Skipped" : String(stageState.reverse)], ["LS1", stageState.ls1], ["LS2", stageState.ls2], ["Real length", `${stageState.length} mm`]]) table.append(stageText("dt", label), stageText("dd", value ?? "Skipped"));
  stageWizard.append(table); const qr = stageText("div", "QR payload preview\n" + stageConfig()); qr.className = "qr-placeholder"; stageWizard.append(qr);
  const footer = stageFooter(); const download = stageButton("Download configuration", "primary-button"); download.addEventListener("click", downloadStageConfig); const fresh = stageButton("New test", "secondary-button"); fresh.addEventListener("click", resetStage); footer.append(download, fresh); stageWizard.append(footer); renderStageResults();
}
function renderStageResults() {
  const rows = JSON.parse(localStorage.getItem("stage-results") || "[]"); if (!rows.length) return;
  const section = document.createElement("section"); section.className = "results-section"; section.append(stageText("h3", "Recorded stages"));
  const table = document.createElement("table"); table.innerHTML = "<thead><tr><th>Stage</th><th>Type</th><th>Result</th><th>Length</th></tr></thead>"; const body = document.createElement("tbody");
  rows.forEach((row) => { const tr = document.createElement("tr"); [row.name, row.type, "Recorded", `${row.length} mm`].forEach((value) => tr.append(stageText("td", value))); body.append(tr); }); table.append(body); section.append(table); stageWizard.append(section);
}
function resetStage() { Object.assign(stageState, {step: 0, name: "", type: "", limitMode: "", ls1: null, ls2: null, reverse: null, length: "153", saved: false}); window.renderStage(); }
window.renderStage = function renderStage() {
  stageWizard.replaceChildren(); stageWizard.classList.remove("limits-gif-background"); document.getElementById("wizard-title").textContent = stageSteps[stageState.step];
  [renderStageSetup, renderStageType, renderStageLimits, renderStageDirection, renderStageSummary][stageState.step]();
};
