const hardwarePanel = document.getElementById("hardware");
const hardwareForm = document.getElementById("hardware-form");
const hardwareMessage = document.getElementById("hardware-message");
const screens = document.querySelectorAll("[data-screen]");
let currentScreen = "operation";
let viewVersion = 0;
let saving = false;
let latestHardwareState;

function field(label, value) {
  const wrapper = text("label", label);
  wrapper.append(value);
  return wrapper;
}

function select(name, values, value) {
  const node = document.createElement("select");
  node.name = name;
  for (const [key, label] of values) {
    const option = text("option", label);
    option.value = key;
    node.append(option);
  }
  node.value = value;
  return node;
}

function hardwareButton(label, action, callback) {
  const button = text("button", label);
  button.type = action;
  if (callback) button.addEventListener("click", callback);
  return button;
}

const numberDialog = document.getElementById("number-dialog");
const numberValue = document.getElementById("number-value");
let numberTarget;

function openNumberPad(input, label) {
  numberTarget = input;
  document.getElementById("number-label").textContent = label;
  numberValue.value = input.value;
  numberValue.setCustomValidity("");
  numberDialog.returnValue = "";
  numberDialog.showModal();
  numberValue.select();
}

for (const key of ["7", "8", "9", "4", "5", "6", "1", "2", "3", ".", "0", "⌫"]) {
  const button = hardwareButton(key, "button", () => {
    const start = numberValue.selectionStart;
    const end = numberValue.selectionEnd;
    numberValue.setRangeText(key === "⌫" ? "" : key,
      key === "⌫" && start === end ? Math.max(0, start - 1) : start, end, "end");
    numberValue.setCustomValidity("");
    numberValue.focus();
  });
  document.getElementById("number-keys").append(button);
}
numberValue.addEventListener("input", () => numberValue.setCustomValidity(""));
numberDialog.querySelector("form").addEventListener("submit", (event) => {
  if (event.submitter?.value === "cancel") return;
  if (numberValue.value && !/^\d+(?:[.,]\d+)?$/.test(numberValue.value)) {
    event.preventDefault();
    numberValue.setCustomValidity("Zadejte nezáporné číslo.");
    numberValue.reportValidity();
  }
});
numberDialog.addEventListener("close", () => {
  if (numberDialog.returnValue === "save" && numberTarget?.isConnected) {
    numberTarget.value = numberValue.value.replace(",", ".");
  }
  numberTarget = null;
});

function hardwareRow(label) {
  const row = text("div", "");
  row.className = "hardware-row";
  row.append(text("strong", label));
  return row;
}

function displayValue(id) {
  const output = document.createElement("output");
  output.id = id;
  return output;
}

async function hardwareRequest(body) {
  const options = body ? {method: "POST", headers: {"Content-Type": "application/json"},
    body: JSON.stringify(body)} : {};
  const response = await fetch("/api/hardware", options);
  const state = await response.json();
  if (!response.ok) throw Error(state.error || "Hardware není dostupný.");
  return state;
}

function refreshValues(state) {
  window.updateStageLimitState?.(state);
  window.updateStageMotorState?.(state.stage_motor);
  if (currentScreen === "operation") {
    const {percent, raw} = state.pot;
    document.getElementById("operation-pot").textContent = percent === null ? "—" : `${percent} %`;
    document.getElementById("pot-dial").style.setProperty("--reading", `${percent ?? 0}%`);
    document.getElementById("operation-pot-label").textContent =
      raw === null ? "ADC bez hodnoty" : percent === null ? "Čeká na kalibraci" : "Živá poloha";
  } else if (currentScreen === "controllers") {
    state.controllers.forEach((serial, index) => {
      const device = state.devices.find((item) => item.key === serial);
      const output = document.getElementById(`controller-${index}`);
      if (output) output.textContent = !serial ? "Nepřiřazen" : device ?
        `USB připojeno · ${device.port}` : "Odpojeno";
    });
  } else if (currentScreen === "inputs") {
    state.limits.forEach((item, index) => {
      const output = document.getElementById(`limit-${index}`);
      if (output) output.textContent = item.level === null ? (item.chip ? "GPIO nedostupné" : "Nenastaveno")
        : `${item.active ? "Sepnutý limit" : "Klid"} · GPIO ${item.level}`;
    });
    const output = document.getElementById("pot-reading");
    if (output) output.textContent = state.pot.raw === null ? "ADC bez hodnoty"
      : `${state.pot.percent === null ? "Nekalibrováno" : state.pot.percent + " %"} · raw ${state.pot.raw}`;
    const points = document.getElementById("pot-points");
    if (points) points.textContent = `0 %: ${state.pot.zero ?? "–"} · 100 %: ${state.pot.full ?? "–"}`;
  }
}

function renderHardware(state) {
  latestHardwareState = state;
  hardwareForm.replaceChildren();
  if (currentScreen === "controllers") {
    const choices = [["", "Nepřiřazen"]];
    for (const device of state.devices) {
      if (device.key && !choices.some(([key]) => key === device.key)) {
        choices.push([device.key, `${device.name || "Phidget"} · ${device.serial || "port " + device.port}`]);
      }
    }
    for (const saved of state.controllers) {
      if (saved && !choices.some(([key]) => key === saved)) choices.push([saved, `${saved} · odpojen`]);
    }
    state.controllers.forEach((serial, index) => {
      const row = hardwareRow(`Kontrolér ${index + 1}`);
      row.append(field("USB zařízení", select(`serial${index}`, choices, serial)),
        displayValue(`controller-${index}`));
      const profile = state.profiles[index];
      const fields = text("div", "");
      fields.className = "controller-profile";
      for (const [name, label] of [["speed", "Rychlost (krok/s)"], ["current", "Proud (A)"],
        ["acceleration", "Akcelerace (krok/s²)"]]) {
        const input = document.createElement("input");
        input.type = "number";
        input.min = "0";
        input.step = "any";
        input.inputMode = "none";
        input.addEventListener("click", () => openNumberPad(input, label));
        input.name = `${name}${index}`;
        input.value = profile[name] ?? "";
        fields.append(field(label, input));
      }
      fields.append(field("Směr", select(`direction${index}`, [[1, "+ Plus"], [-1, "− Minus"]], profile.direction)));
      row.append(fields);
      hardwareForm.append(row);
    });
    if (!state.devices.length) hardwareMessage.textContent = "Připojte kontroléry k USB a obnovte seznam.";
    else if (state.devices.some((device) => !device.serial)) {
      hardwareMessage.textContent = "Jednotka bez sériového čísla je přiřazená podle USB portu.";
    }
  } else {
    const stageInputs = window.isStageMode?.() === true;
    state.limits.forEach((limit, index) => {
      const chips = [...new Set([...state.chips, limit.chip].filter(Boolean))];
      const row = hardwareRow(`Limit ${index + 1}`);
      const inputs = [field("GPIO čip", select(`chip${index}`, [["", "Nenastaveno"], ...chips.map((name) => [name, name])], limit.chip))];
      if (stageInputs) {
        inputs.push(field("GPIO pin (BCM)", select(`line${index}`, Array.from({length: 28}, (_, pin) => [pin, String(pin)]),
          limit.line === "" || limit.line == null ? index : limit.line)),
          field("Pozice", select(`position${index}`, [["Left", "Left"], ["Right", "Right"]],
            limit.position || (index === 0 ? "Left" : "Right"))));
        const contact = document.createElement("input");
        contact.type = "hidden";
        contact.name = `contact${index}`;
        contact.value = limit.contact || "NO";
        inputs.push(contact);
      } else {
        inputs.push(field("GPIO offset", select(`line${index}`, Array.from({length: 28}, (_, n) => [n, String(n)]), limit.line === "" ? 0 : limit.line)),
          field("Kontakt", select(`contact${index}`, [["NO", "NO"], ["NC", "NC"]], limit.contact)));
      }
      inputs.push(displayValue(`limit-${index}`));
      row.append(...inputs);
      hardwareForm.append(row);
    });
    if (!stageInputs) {
      const row = hardwareRow("Potenciometr");
      const channels = [...new Set([...state.channels, state.pot.channel].filter(Boolean))];
      const ohms = document.createElement("input");
      ohms.name = "ohms";
      ohms.type = "number";
      ohms.min = "0.01";
      ohms.max = "10000000";
      ohms.step = "any";
      ohms.value = state.pot.ohms ?? "";
      row.append(field("ADC kanál", select("channel", [["", "Nenastaveno"], ...channels.map((name) => [name, name])], state.pot.channel)),
        field("GPIO modulu (BCM)", select("pot-gpio", [["", "Nenastaveno"],
          ...Array.from({length: 28}, (_, pin) => [pin, String(pin)])], state.pot.gpio ?? "")),
        field("Odpor (Ω)", ohms), displayValue("pot-reading"));
      hardwareForm.append(row);
    }
  }
  const actions = text("div", "");
  actions.className = "hardware-actions";
  actions.append(hardwareButton("Uložit", "submit"),
    hardwareButton("Obnovit zařízení", "button", () => openScreen(currentScreen)));
  if (currentScreen === "inputs" && window.isStageMode?.() !== true) {
    for (const [position, label] of [["zero", "Nastavit 0 %"], ["full", "Nastavit 100 %"]]) {
      const button = hardwareButton(label, "button", () => saveHardware({action: "calibrate", position}));
      button.disabled = !state.pot.channel;
      actions.append(button);
    }
    actions.append(displayValue("pot-points"));
  }
  hardwareForm.append(actions);
  refreshValues(state);
}

async function openScreen(screen) {
  if (window.routeNavigation?.(screen)) return;
  currentScreen = screen;
  const version = ++viewVersion;
  screens.forEach((button) => button.setAttribute("aria-pressed", button.dataset.screen === screen ||
    (screen === "inventory" && button.dataset.screen === "operation")));
  document.getElementById("inventory").hidden = screen !== "inventory";
  document.getElementById("operation").hidden = screen !== "operation";
  hardwarePanel.hidden = screen === "inventory" || screen === "operation";
  if (hardwarePanel.hidden) return;
  document.getElementById("hardware-title").textContent = screen === "controllers" ? "USB kontroléry" : "Vstupy a kalibrace";
  hardwareMessage.textContent = "";
  hardwareForm.replaceChildren();
  try {
    const state = await hardwareRequest();
    if (version === viewVersion) renderHardware(state);
  } catch (error) {
    if (version === viewVersion) hardwareMessage.textContent = error.message;
  }
}

async function saveHardware(body) {
  if (saving) return;
  saving = true;
  const version = viewVersion;
  try {
    const state = await hardwareRequest(body);
    if (version === viewVersion) {
      hardwareMessage.textContent = "Uloženo.";
      renderHardware(state);
    }
  } catch (error) {
    if (version === viewVersion) hardwareMessage.textContent = error.message;
  } finally {
    saving = false;
  }
}

hardwareForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const values = new FormData(hardwareForm);
  if (currentScreen === "controllers") {
    const profiles = [0, 1].map((index) => {
      const profile = {};
      for (const name of ["speed", "current", "acceleration"]) {
        const value = values.get(`${name}${index}`);
        profile[name] = value === "" ? null : Number(value);
      }
      profile.direction = Number(values.get(`direction${index}`));
      return profile;
    });
    saveHardware({action: "controllers", serials: [values.get("serial0"), values.get("serial1")], profiles});
  } else if (currentScreen === "inputs") {
    const stageInputs = window.isStageMode?.() === true;
    const limits = [0, 1].map((i) => ({chip: values.get(`chip${i}`),
      line: stageInputs ? (values.get(`line${i}`) === "" ? "" : Number(values.get(`line${i}`))) : Number(values.get(`line${i}`)),
      contact: values.get(`contact${i}`),
      ...(stageInputs ? {position: values.get(`position${i}`)} : {})}));
    saveHardware({action: "inputs", limits,
      channel: stageInputs ? latestHardwareState.pot.channel : values.get("channel"),
      ohms: stageInputs ? latestHardwareState.pot.ohms : (values.get("ohms") ? Number(values.get("ohms")) : null),
      gpio: stageInputs ? latestHardwareState.pot.gpio : (values.get("pot-gpio") ? Number(values.get("pot-gpio")) : null)});
  }
});

screens.forEach((button) => button.addEventListener("click", () => openScreen(button.dataset.screen)));
async function pollHardware() {
  const version = viewVersion;
  try {
    if (currentScreen !== "inventory" || window.isStageMode?.() === true) {
      const state = await hardwareRequest();
      if (version === viewVersion) refreshValues(state);
    }
  } catch (error) {
    if (version === viewVersion) hardwareMessage.textContent = error.message;
  } finally {
    setTimeout(pollHardware, 1000);
  }
}
document.getElementById("drive-list").addEventListener("click", () => {
  openScreen("inventory");
  scan();
});

const previewSliders = ["speed-setpoint", "brake-setpoint"].map((id) => document.getElementById(id));
const stop = document.getElementById("emergency-stop");
const resetStop = document.getElementById("reset-stop");

function showSetpoint(slider) {
  document.getElementById(slider.id + "-value").textContent = `${slider.value} %`;
  slider.parentElement.style.setProperty("--level", `${slider.value}%`);
}

for (const slider of previewSliders) {
  slider.addEventListener("input", () => showSetpoint(slider));
}

stop.addEventListener("click", () => {
  for (const slider of previewSliders) {
    slider.value = 0;
    slider.disabled = true;
    showSetpoint(slider);
  }
  openScreen("operation");
  if (window.isStageMode?.()) {
    window.stageDriveAction?.("stage_estop").catch((error) => {
      hardwareMessage.textContent = error.message;
    });
  }
  stop.disabled = true;
  stop.querySelector("small").textContent = "ZAJIŠTĚNO";
  resetStop.disabled = false;
});
resetStop.addEventListener("click", () => {
  previewSliders.forEach((slider) => { slider.disabled = false; });
  stop.disabled = false;
  stop.querySelector("small").textContent = "NOUZOVÉ";
  resetStop.disabled = true;
});

const logButton = document.getElementById("write-log");
logButton.addEventListener("click", async () => {
  logButton.disabled = true;
  const status = document.getElementById("log-status");
  try {
    const response = await fetch("/api/log", {
      method: "POST",
      headers: {"Content-Type": "application/json"},
      body: JSON.stringify({speed: Number(previewSliders[0].value),
        brake: Number(previewSliders[1].value), stopped: stop.disabled}),
    });
    const data = await response.json();
    if (!response.ok) throw Error(data.error);
    status.textContent = "Uloženo do log.CSV";
  } catch (error) {
    status.textContent = error.message || "Záznam se nepodařilo uložit.";
  } finally {
    logButton.disabled = false;
  }
});

pollHardware();
