const stageWizard = document.getElementById("wizard");
const stageSteps = ["Stage setup", "Stage type", "Limit switches", "Direction", "Summary"];
const stageState = {step: 0, name: "", type: "", limitMode: "", ls1: null, ls2: null,
  reverse: null, length: "153", saved: false};

function stageText(tag, value) { const node = document.createElement(tag); node.textContent = value; return node; }
function stageButton(label, className = "") { const node = stageText("button", label); node.type = "button"; node.className = className; return node; }
function stageImage() { const node = document.createElement("img"); node.src = "/assets/linear-stage-blueprint.png"; node.alt = "Stage technical blueprint"; node.className = "stage-image"; return node; }
function stageCard(title, copy) { const node = document.createElement("div"); node.className = "instruction-card"; node.append(stageText("h3", title), stageText("p", copy)); return node; }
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
  input.addEventListener("focus", () => { if (!document.getElementById("text-dialog").open) openStageKeyboard(input); });
  stageWizard.append(input);
  const footer = stageFooter(false); next.addEventListener("click", stageNext); footer.append(next); stageWizard.append(footer);
}
function renderStageType() {
  stageWizard.append(stageText("h3", "Select device type"), stageText("p", "Choose the stage family that best matches the connected device."));
  const choices = document.createElement("div"); choices.className = "choice-grid";
  for (const [value, label, description] of [["linear", "Linear stage", "Translation along one axis"], ["rotary", "Rotary stage", "Angular movement"], ["iris", "Iris", "Opening and closing blades"]]) {
    const item = stageButton("", "choice-card"); const picture = stageImage(); item.append(picture, stageText("strong", label), stageText("small", description));
    item.addEventListener("click", () => {
      stageState.type = value;
      choices.classList.toggle("linear-expanded", value === "linear");
      choices.querySelectorAll("button").forEach((node) => node.classList.toggle("selected", node === item));
      choices.querySelectorAll(".choice-card").forEach((node) => node.classList.toggle("linear-choice", node === item && value === "linear"));
      choices.querySelectorAll(".stage-image").forEach((node) => { node.src = "/assets/linear-stage-blueprint.png"; node.alt = "Stage technical blueprint"; });
      if (value === "linear") { picture.src = "/assets/linear-stage-rotation-play-once.gif"; picture.alt = "Linear stage rotation animation"; }
      next.disabled = false;
    }); choices.append(item);
  }
  stageWizard.append(choices); const footer = stageFooter(); const next = stageButton("Continue", "primary-button"); next.disabled = !stageState.type; next.addEventListener("click", stageNext); footer.append(next); stageWizard.append(footer);
}
function renderStageLimits() {
  stageWizard.append(stageImage(), stageText("h3", "Limit switches"), stageText("p", "Are the limit switches present and can they be activated manually?"));
  if (!stageState.limitMode) {
    const answers = document.createElement("div"); answers.className = "answer-grid";
    for (const [value, label] of [["manual", "YES"], ["none", "NO"], ["end", "Stage is at an end position"]]) {
      const item = stageButton(label, "answer-button"); item.addEventListener("click", () => { stageState.limitMode = value; if (value !== "manual") { stageState.ls1 = "skipped"; stageState.ls2 = "skipped"; } window.renderStage(); }); answers.append(item);
    }
    stageWizard.append(answers); return;
  }
  const index = stageState.ls1 === null ? 1 : 2; const side = index === 1 ? "right" : "left";
  stageWizard.append(stageCard(`Press limit switch ${index}`, `Please press limit switch ${index} on the ${side} side of the stage.`));
  const footer = stageFooter(); const pressed = stageButton(`Limit switch ${index} pressed`, "primary-button"); const skip = stageButton("Not responding — Skip", "secondary-button");
  pressed.addEventListener("click", () => { stageState[`ls${index}`] = side; if (index === 1) window.renderStage(); else stageNext(); });
  skip.addEventListener("click", () => { stageState[`ls${index}`] = "skipped"; if (index === 1) window.renderStage(); else stageNext(); }); footer.append(pressed, skip); stageWizard.append(footer);
}
function renderStageDirection() {
  stageWizard.append(stageImage(), stageText("h3", "Verify movement direction"), stageText("p", "Press Run and observe the stage. Then select the direction you observed."));
  const run = stageButton("▶  Run stage", "run-button"); const status = stageText("output", "Motor command preview — no hardware connected"); status.className = "simulation-note";
  run.addEventListener("click", () => { status.textContent = "Stage running in simulation. Select the observed direction."; run.disabled = true; }); stageWizard.append(run, status);
  const choices = document.createElement("div"); choices.className = "answer-grid";
  for (const [value, label] of [[false, "Forward"], [true, "Reverse"]]) { const item = stageButton(label, "answer-button"); item.addEventListener("click", () => { stageState.reverse = value; stageNext(); }); choices.append(item); } stageWizard.append(choices);
  const footer = stageFooter(); const skip = stageButton("Skip direction", "secondary-button"); skip.addEventListener("click", () => { stageState.reverse = null; stageNext(); }); footer.append(skip); stageWizard.append(footer);
}
function renderStageSummary() {
  if (!stageState.saved) saveStage();
  stageWizard.append(stageText("h3", "Test summary"), stageText("p", "Review the captured information before saving the stage record."));
  const length = document.createElement("input"); length.className = "text-input compact"; length.type = "number"; length.min = "0"; length.step = "any"; length.value = stageState.length;
  length.addEventListener("input", () => { stageState.length = length.value; }); stageWizard.append(stageCard("Real length", "Measured stage length in millimetres."), length);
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
  stageWizard.replaceChildren(); document.getElementById("step-label").textContent = `STEP ${stageState.step + 1} / 5`; document.getElementById("wizard-title").textContent = stageSteps[stageState.step]; document.getElementById("wizard-status").textContent = stageState.step === 4 ? "COMPLETE" : "IN PROGRESS";
  [renderStageSetup, renderStageType, renderStageLimits, renderStageDirection, renderStageSummary][stageState.step]();
};
document.getElementById("stage-mode-menu").addEventListener("click", () => document.getElementById("mode-menu").click());
