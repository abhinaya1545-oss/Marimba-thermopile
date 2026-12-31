(() => {
  "use strict";

  const WIDTH = 960;
  const HEIGHT = 500;
  const DOOR_COST = 4;
  const REF_GRADIENT_C = 30;
  const SAVE_KEY = "marimba-thermopile.static-release.v1";
  const LEVELS = {
    1: {
      name: "Level 1 · Intro",
      summary: "Harvest a temperature gradient and power two auxiliary doors.",
      instruction: "Pair the cooling nodes with embers on Rails A and B.",
      rails: ["A", "B", "C"],
      goals: ["A", "B"],
      dampeners: false,
      nodes: [
        { id: "ember-a", name: "Ember I", charge: "ember", temp: 80, capacity: 2, rail: "A", slot: 0 },
        { id: "ember-b", name: "Ember II", charge: "ember", temp: 80, capacity: 2, rail: "B", slot: 0 },
        { id: "cooling-a", name: "Cooling I", charge: "cooling", temp: 20, capacity: 2, rail: "B", slot: 1 },
        { id: "cooling-b", name: "Cooling II", charge: "cooling", temp: 20, capacity: 2, rail: "C", slot: 0 }
      ]
    },
    2: {
      name: "Level 2 · Advanced",
      summary: "Route six nodes while avoiding same-charge rail collisions and active dampeners.",
      instruction: "Power Rails A, B and C. Move once per short recovery window.",
      rails: ["A", "B", "C", "D"],
      goals: ["A", "B", "C"],
      dampeners: true,
      warningMs: 2200,
      activeMs: 3000,
      recoveryMs: 1800,
      nodes: [
        { id: "ember-a", name: "Ember I", charge: "ember", temp: 80, capacity: 2, rail: "A", slot: 0 },
        { id: "ember-b", name: "Ember II", charge: "ember", temp: 80, capacity: 2, rail: "B", slot: 0 },
        { id: "ember-c", name: "Ember III", charge: "ember", temp: 80, capacity: 2, rail: "D", slot: 0 },
        { id: "cooling-a", name: "Cooling I", charge: "cooling", temp: 20, capacity: 2, rail: "B", slot: 1 },
        { id: "cooling-b", name: "Cooling II", charge: "cooling", temp: 20, capacity: 2, rail: "C", slot: 0 },
        { id: "cooling-c", name: "Cooling III", charge: "cooling", temp: 20, capacity: 2, rail: "D", slot: 1 }
      ]
    }
  };
  const COLORS = {
    bg: "#151d1d", rail: "#111918", railEdge: "#354342", text: "#e8e6d8",
    muted: "#98a4a0", ember: "#ffad55", cooling: "#70d8d0", green: "#b8e59e",
    danger: "#ff8982", warning: "#e27570", slot: "#202b29", selected: "#f7f5df"
  };
  const canvas = document.querySelector("#scene");
  const ctx = canvas.getContext("2d");
  const stageDescription = document.querySelector("#stage-description");
  const stageName = document.querySelector("#stage-name");
  const heatValue = document.querySelector("#heat-value");
  const phaseValue = document.querySelector("#phase-value");
  const doorReadout = document.querySelector("#door-readout");
  const doorValue = document.querySelector("#door-value");
  const statusElement = document.querySelector("#status");
  const ruleText = document.querySelector("#rule-text");
  const nextButton = document.querySelector("#next-button");
  const retryButton = document.querySelector("#retry-button");
  const playAgainButton = document.querySelector("#play-again-button");
  const muteButton = document.querySelector("#mute-button");
  const checkButton = document.querySelector("#check-button");
  const resultElement = document.querySelector("#result");
  const resultTitle = document.querySelector("#result-title");
  const resultMessage = document.querySelector("#result-message");
  const resultAction = document.querySelector("#result-action");
  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let audioContext = null;
  let audioGain = null;

  const state = {
    stage: 1,
    nodes: [],
    selectedId: null,
    cursorIndex: 0,
    phase: "inactive",
    phaseStartedAt: 0,
    movesInWindow: 0,
    intervalId: null,
    timerStarts: 0,
    stageWon: false,
    completedStages: { 1: false, 2: false },
    result: "none",
    status: "Level 1 ready. Pair cooling nodes with embers.",
    collected: 0,
    chargedRails: new Set(),
    invalidObject: null,
    feedback: "none",
    feedbackUntil: 0,
    muted: false,
    pointerObjects: [],
    animationFrame: 0
  };

  function config() { return LEVELS[state.stage]; }
  function cloneOpening(level = state.stage) { return LEVELS[level].nodes.map(node => ({ ...node })); }
  function occupiedNode(rail, slot) { return state.nodes.find(node => node.rail === rail && node.slot === slot); }
  function currentEnergy(rail) {
    const pair = state.nodes.filter(node => node.rail === rail);
    if (pair.length !== 2) return 0;
    const ember = pair.find(node => node.charge === "ember");
    const cooling = pair.find(node => node.charge === "cooling");
    if (!ember || !cooling) return 0;
    return Math.floor(Math.min(ember.capacity, cooling.capacity) * Math.abs(ember.temp - cooling.temp) / REF_GRADIENT_C);
  }
  function hasPoweredPair(rail) {
    return state.chargedRails.has(rail);
  }
  function solved() {
    return config().goals.every(rail => state.nodes.filter(node => node.rail === rail).length === 2
      && state.nodes.some(node => node.rail === rail && node.charge === "ember")
      && state.nodes.some(node => node.rail === rail && node.charge === "cooling"))
      && state.nodes.every(node => config().goals.includes(node.rail))
      && config().goals.every(rail => hasPoweredPair(rail));
  }
  function getHeatTarget() { return config().goals.length * DOOR_COST; }
  function getPhaseDuration() {
    if (state.phase === "warning") return config().warningMs;
    if (state.phase === "active") return config().activeMs;
    return config().recoveryMs;
  }
  function unlockAudio() {
    if (state.muted) return;
    if (!audioContext && window.AudioContext) {
      try {
        audioContext = new window.AudioContext();
        audioGain = audioContext.createGain();
        audioGain.gain.value = 0.08;
        audioGain.connect(audioContext.destination);
      } catch (error) {
        statusElement.textContent = "Audio unavailable; visual feedback remains active.";
        console.warn("Web Audio could not start.", error);
        return;
      }
    }
    if (audioContext && audioContext.state === "suspended") {
      audioContext.resume().catch(error => console.warn("Web Audio resume failed.", error));
    }
  }
  function playCue(cue) {
    if (state.muted || !audioContext || !audioGain) return;
    const notes = cue === "valid" ? [[660, 0, .09], [880, .07, .12]]
      : cue === "warning" ? [[220, 0, .14], [185, .17, .14]]
        : [[523, 0, .15], [659, .12, .15], [784, .24, .24]];
    for (const [frequency, offset, duration] of notes) {
      const oscillator = audioContext.createOscillator();
      const envelope = audioContext.createGain();
      const start = audioContext.currentTime + offset;
      oscillator.type = cue === "warning" ? "triangle" : "sine";
      oscillator.frequency.setValueAtTime(frequency, start);
      envelope.gain.setValueAtTime(.0001, start);
      envelope.gain.exponentialRampToValueAtTime(.45, start + .012);
      envelope.gain.exponentialRampToValueAtTime(.0001, start + duration);
      oscillator.connect(envelope);
      envelope.connect(audioGain);
      oscillator.start(start);
      oscillator.stop(start + duration + .01);
    }
  }
  function phaseRemaining(now = Date.now()) {
    return Math.max(0, getPhaseDuration() - (now - state.phaseStartedAt));
  }

  function save() {
    const saveData = {
      version: 1,
      stage: state.stage,
      nodes: state.nodes.map(({ id, rail, slot }) => ({ id, rail, slot })),
      chargedRails: [...state.chargedRails],
      collected: state.collected,
      completedStages: state.completedStages,
      result: state.result
    };
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(saveData));
    } catch (error) {
      statusElement.textContent = "Local save unavailable. Current play remains active.";
      console.warn("Thermopile save could not be written.", error);
    }
  }

  function restore() {
    let raw;
    try { raw = localStorage.getItem(SAVE_KEY); }
    catch (error) {
      statusElement.textContent = "Local save unavailable. Starting a fresh game.";
      console.warn("Thermopile save could not be read.", error);
      return false;
    }
    if (!raw) return false;
    try {
      const saved = JSON.parse(raw);
      if (saved.version !== 1 || !LEVELS[saved.stage] || !Array.isArray(saved.nodes)) throw new Error("unsupported save");
      const source = LEVELS[saved.stage];
      if (saved.nodes.length !== source.nodes.length) throw new Error("wrong node count");
      const restored = cloneOpening(saved.stage);
      const ids = new Set();
      const positions = new Set();
      for (const entry of saved.nodes) {
        const node = restored.find(item => item.id === entry.id);
        const position = `${entry.rail}:${entry.slot}`;
        if (!node || ids.has(entry.id) || !source.rails.includes(entry.rail)
          || !Number.isInteger(entry.slot) || entry.slot < 0 || entry.slot > 1 || positions.has(position)) {
          throw new Error("invalid node positions");
        }
        node.rail = entry.rail;
        node.slot = entry.slot;
        ids.add(entry.id);
        positions.add(position);
      }
      const charged = new Set(saved.chargedRails);
      if (ids.size !== restored.length || [...charged].some(rail => !source.goals.includes(rail))
        || !Number.isInteger(saved.collected) || saved.collected !== charged.size * DOOR_COST
        || source.rails.some(rail => {
          const charges = restored.filter(node => node.rail === rail).map(node => node.charge);
          return new Set(charges).size !== charges.length;
        })) throw new Error("invalid saved game state");
      state.stage = saved.stage;
      state.nodes = restored;
      state.chargedRails = charged;
      state.collected = saved.collected;
      state.completedStages = {
        1: saved.completedStages && saved.completedStages[1] === true,
        2: saved.completedStages && saved.completedStages[2] === true
      };
      state.stageWon = solved();
      if (state.completedStages[state.stage] !== state.stageWon) throw new Error("completion does not match layout");
      if (state.completedStages[2] && (!state.completedStages[1] || state.stage !== 2 || !state.stageWon)) {
        throw new Error("invalid final completion");
      }
      state.result = state.stage === 2 && state.stageWon ? "victory" : "none";
      state.status = state.stageWon ? "Saved stage restored. All auxiliary doors remain powered." : "Saved node positions and heat restored.";
      if (state.stage === 2 && !state.stageWon) startCycle();
      return true;
    } catch (error) {
      state.status = "Saved game was invalid; a fresh Level 1 has started.";
      console.warn("Thermopile save was rejected.", error);
      return false;
    }
  }

  function buildOpening(level = state.stage) {
    state.nodes = cloneOpening(level);
    state.selectedId = null;
    state.stageWon = false;
    state.result = "none";
    state.chargedRails = new Set();
    state.collected = 0;
    for (const rail of LEVELS[level].goals) {
      if (currentEnergyFor(level, rail, state.nodes) >= DOOR_COST) {
        state.chargedRails.add(rail);
        state.collected += DOOR_COST;
      }
    }
  }
  function currentEnergyFor(level, rail, nodes) {
    const source = LEVELS[level];
    const pair = nodes.filter(node => node.rail === rail);
    if (pair.length !== 2) return 0;
    const ember = pair.find(node => node.charge === "ember");
    const cooling = pair.find(node => node.charge === "cooling");
    if (!ember || !cooling) return 0;
    return Math.floor(Math.min(ember.capacity, cooling.capacity) * Math.abs(ember.temp - cooling.temp) / REF_GRADIENT_C);
  }

  function pointFor(railIndex) {
    const margin = 30;
    const gap = 14;
    const railWidth = (WIDTH - margin * 2 - gap * (config().rails.length - 1)) / config().rails.length;
    return { x: margin + railIndex * (railWidth + gap), y: 112, width: railWidth, height: 274 };
  }
  function slotRect(railIndex, slotIndex) {
    const rail = pointFor(railIndex);
    return { x: rail.x + 13, y: 183 + slotIndex * 98, width: rail.width - 26, height: 82 };
  }
  function sceneObjects() {
    const objects = [];
    config().rails.forEach((rail, railIndex) => {
      for (let slot = 0; slot < 2; slot += 1) {
        const node = occupiedNode(rail, slot);
        const rect = slotRect(railIndex, slot);
        if (node) objects.push({ kind: "node", id: node.id, rail, slot, rect });
        else objects.push({ kind: "slot", id: `${rail}:${slot}`, rail, slot, rect });
      }
    });
    return objects;
  }

  function roundedRect(x, y, width, height, radius, fill, stroke) {
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, radius);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.stroke(); }
  }
  function drawBackground() {
    const gradient = ctx.createLinearGradient(0, 0, WIDTH, HEIGHT);
    gradient.addColorStop(0, "#1c2926");
    gradient.addColorStop(1, "#121a1a");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.fillStyle = "#d5d9c7";
    ctx.font = "600 14px Consolas, monospace";
    ctx.textAlign = "left";
    ctx.fillText("THERMOPILE NETWORK", 30, 38);
    ctx.fillStyle = COLORS.muted;
    ctx.font = "12px Segoe UI, sans-serif";
    ctx.fillText(`${config().instruction}  ·  80°C → 20°C = 60°C gradient`, 30, 62, WIDTH - 60);
    ctx.fillStyle = state.phase === "warning" ? COLORS.ember
      : state.phase === "active" ? COLORS.danger
        : state.phase === "recovery" ? COLORS.green : COLORS.muted;
    ctx.textAlign = "right";
    ctx.font = "600 12px Consolas, monospace";
    ctx.fillText(state.phase === "inactive" ? "DAMPENERS INACTIVE" : state.phase.toUpperCase(), WIDTH - 30, 39);
    ctx.textAlign = "left";
  }
  function drawRail(rail, index) {
    const rect = pointFor(index);
    const goal = config().goals.includes(rail);
    const paired = state.nodes.filter(node => node.rail === rail).length === 2
      && state.nodes.some(node => node.rail === rail && node.charge === "ember")
      && state.nodes.some(node => node.rail === rail && node.charge === "cooling");
    const completed = state.chargedRails.has(rail);
    ctx.lineWidth = completed ? 2 : 1;
    roundedRect(rect.x, rect.y, rect.width, rect.height, 12, completed ? "#1b2a21" : COLORS.rail,
      completed ? COLORS.green : COLORS.railEdge);
    ctx.fillStyle = COLORS.text;
    ctx.font = "700 16px Consolas, monospace";
    ctx.fillText(`RAIL ${rail}`, rect.x + 14, rect.y + 27);
    ctx.textAlign = "right";
    ctx.fillStyle = completed ? COLORS.green : COLORS.muted;
    ctx.font = "11px Consolas, monospace";
    ctx.fillText(completed ? "CHARGE SPENT" : goal ? `${state.chargedRails.has(rail) ? DOOR_COST : currentEnergy(rail)} / ${DOOR_COST} HEAT` : "STAGING", rect.x + rect.width - 13, rect.y + 26);
    ctx.textAlign = "left";

    for (let slotIndex = 0; slotIndex < 2; slotIndex += 1) {
      const slot = slotRect(index, slotIndex);
      const node = occupiedNode(rail, slotIndex);
      const isCursor = state.pointerObjects[state.cursorIndex]
        && state.pointerObjects[state.cursorIndex].kind === (node ? "node" : "slot")
        && (node ? state.pointerObjects[state.cursorIndex].id === node.id : state.pointerObjects[state.cursorIndex].id === `${rail}:${slotIndex}`);
      const isSelected = node && state.selectedId === node.id;
      const isInvalid = state.invalidObject === (node ? node.id : `${rail}:${slotIndex}`);
      ctx.lineWidth = isCursor || isSelected || isInvalid ? 3 : 1;
      const edge = isInvalid ? COLORS.danger : isCursor || isSelected ? "#ffffff" : completed ? "#708f61" : "#3d4a47";
      roundedRect(slot.x, slot.y, slot.width, slot.height, 9,
        node ? (node.charge === "ember" ? "#ffbd72" : "#8ce2d9") : COLORS.slot, edge);
      if (node) {
        drawNode(node, slot, isSelected);
      } else {
        ctx.fillStyle = state.selectedId ? "#c4d2ca" : "#71807a";
        ctx.font = "13px Segoe UI, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(state.selectedId ? "PLACE NODE" : "EMPTY SLOT", slot.x + slot.width / 2, slot.y + slot.height / 2 + 5);
        ctx.textAlign = "left";
      }
    }
    if (paired && !completed) {
      ctx.fillStyle = COLORS.green;
      ctx.font = "10px Consolas, monospace";
      ctx.fillText("GRADIENT CONTACT", rect.x + 14, rect.y + rect.height - 11);
    }
  }
  function drawNode(node, rect, selected) {
    ctx.save();
    const cx = rect.x + 30;
    const cy = rect.y + rect.height / 2;
    ctx.fillStyle = node.charge === "ember" ? "#7e4815" : "#125c59";
    ctx.beginPath();
    if (node.charge === "ember") ctx.arc(cx, cy, 15, 0, Math.PI * 2);
    else {
      ctx.moveTo(cx, cy - 15);
      ctx.lineTo(cx + 15, cy);
      ctx.lineTo(cx, cy + 15);
      ctx.lineTo(cx - 15, cy);
      ctx.closePath();
    }
    ctx.fill();
    ctx.fillStyle = "#fff4df";
    ctx.font = "700 17px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(node.charge === "ember" ? "+" : "−", cx, cy);
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = "#191d1b";
    ctx.font = "700 13px Segoe UI, sans-serif";
    ctx.fillText(node.name, rect.x + 54, rect.y + 33);
    ctx.font = "11px Consolas, monospace";
    ctx.fillText(`${node.temp}°C · ${node.capacity} CAP`, rect.x + 54, rect.y + 54);
    if (selected) {
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, 21, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }
  function drawCollector(now) {
    const x = 30, y = 410, width = WIDTH - 60, height = 58;
    roundedRect(x, y, width, height, 10, "#182120", state.feedback === "complete" && now < state.feedbackUntil ? COLORS.green : COLORS.railEdge);
    ctx.fillStyle = COLORS.text;
    ctx.font = "700 14px Segoe UI, sans-serif";
    ctx.fillText("THERMAL COLLECTOR", x + 17, y + 24);
    ctx.fillStyle = COLORS.cooling;
    ctx.font = "12px Consolas, monospace";
    ctx.fillText("60°C DIFFERENCE", x + 17, y + 43);
    const barX = x + 262, barY = y + 18, barW = width - 390, barH = 22;
    roundedRect(barX, barY, barW, barH, 7, "#2c3834", null);
    if (barW > 0) roundedRect(barX, barY, barW * Math.min(1, state.collected / getHeatTarget()), barH, 7, COLORS.green, null);
    ctx.fillStyle = "#e8e6d8";
    ctx.font = "700 13px Consolas, monospace";
    ctx.textAlign = "right";
    ctx.fillText(`${state.collected} / ${getHeatTarget()} HEAT`, x + width - 18, y + 34);
    ctx.textAlign = "left";
  }
  function drawEnergy(now) {
    if (state.feedback !== "charge" || now >= state.feedbackUntil || prefersReducedMotion.matches) return;
    const railIndex = config().rails.indexOf(state.feedbackRail);
    if (railIndex < 0) return;
    const railNodes = state.nodes.filter(node => node.rail === state.feedbackRail);
    const collectorX = WIDTH / 2, collectorY = 410;
    const progress = 1 - (state.feedbackUntil - now) / 850;
    for (const node of railNodes) {
      const nodeRect = slotRect(railIndex, node.slot);
      const x = nodeRect.x + 34 + (collectorX - nodeRect.x - 34) * progress;
      const y = nodeRect.y + nodeRect.height / 2 + (collectorY - nodeRect.y - nodeRect.height / 2) * progress;
      ctx.beginPath();
      ctx.fillStyle = node.charge === "ember" ? COLORS.ember : COLORS.cooling;
      ctx.shadowColor = ctx.fillStyle;
      ctx.shadowBlur = 12;
      ctx.arc(x, y, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    }
  }
  function frame(now = performance.now()) {
    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    drawBackground();
    config().rails.forEach(drawRail);
    drawCollector(now);
    drawEnergy(now);
    if (state.feedback === "charge" && now < state.feedbackUntil && !prefersReducedMotion.matches) {
      state.animationFrame = requestAnimationFrame(frame);
    } else state.animationFrame = 0;
  }

  function updateHud() {
    const total = getHeatTarget();
    stageName.textContent = config().name;
    stageDescription.textContent = config().summary;
    heatValue.textContent = `${state.collected} / ${total}`;
    doorValue.textContent = `${state.chargedRails.size} / ${config().goals.length} charges spent`;
    doorReadout.dataset.state = state.stageWon ? "completed" : "idle";
    phaseValue.dataset.phase = state.phase;
    phaseValue.textContent = state.phase === "inactive" ? "Inactive"
      : state.phase === "warning" ? `Warning · ${Math.ceil(phaseRemaining() / 100) / 10}s`
        : state.phase === "active" ? `Active · ${Math.ceil(phaseRemaining() / 100) / 10}s`
          : `Recovery · ${Math.ceil(phaseRemaining() / 100) / 10}s`;
    ruleText.textContent = config().dampeners
      ? "2.2s warning · 3s active · 1.8s recovery · one move"
      : "Untimed · dampeners inactive";
    nextButton.hidden = !(state.stage === 1 && state.stageWon);
    checkButton.hidden = state.stage !== 2 || state.stageWon;
    retryButton.hidden = state.result === "victory";
    playAgainButton.hidden = state.result !== "victory";
    statusElement.textContent = state.status;
    statusElement.dataset.kind = state.feedback === "invalid" ? "invalid"
      : state.feedback === "success" || state.feedback === "complete" ? "success" : "";
    canvas.dataset.stage = String(state.stage);
    canvas.dataset.phase = state.phase;
    canvas.dataset.result = state.result;
    canvas.dataset.score = String(state.collected);
    canvas.dataset.completed = String(state.stageWon);
    canvas.dataset.timerStarts = String(state.timerStarts);
  }

  function render(now) {
    updateHud();
    state.pointerObjects = sceneObjects();
    frame(now);
  }

  function setStatus(message, kind = "normal", invalidObject = null) {
    state.status = message;
    state.feedback = kind;
    state.invalidObject = invalidObject;
    state.feedbackUntil = performance.now() + 850;
    render();
  }
  function clearResult() {
    state.result = "none";
    resultElement.hidden = true;
    resultElement.dataset.result = "none";
  }
  function showResult(type, title, message) {
    state.result = type;
    resultTitle.textContent = title;
    resultMessage.textContent = message;
    resultAction.textContent = type === "victory" ? "Play again" : "Retry stage";
    resultElement.dataset.result = type;
    resultElement.hidden = false;
    updateHud();
    save();
  }
  function setPhase(phase) {
    state.phase = phase;
    state.phaseStartedAt = Date.now();
    state.movesInWindow = phase === "recovery" ? 1 : 0;
    if (phase === "warning") playCue("warning");
    render();
  }
  function stopCycle() {
    if (state.intervalId !== null) {
      clearInterval(state.intervalId);
      state.intervalId = null;
    }
  }
  function startCycle() {
    stopCycle();
    if (!config().dampeners || state.stageWon) return;
    state.timerStarts += 1;
    setPhase("warning");
    state.intervalId = window.setInterval(tick, 50);
  }
  function tick() {
    if (!config().dampeners || state.stageWon) {
      stopCycle();
      return;
    }
    let remaining = Date.now() - state.phaseStartedAt;
    const order = ["warning", "active", "recovery"];
    while (remaining >= getPhaseDuration()) {
      remaining -= getPhaseDuration();
      const next = (order.indexOf(state.phase) + 1) % order.length;
      setPhase(order[next]);
      state.phaseStartedAt = Date.now() - remaining;
    }
    updateHud();
  }
  function startStage(level, message) {
    stopCycle();
    clearResult();
    state.stage = level;
    state.completedStages = level === 1
      ? { 1: false, 2: false }
      : { 1: true, 2: false };
    buildOpening(level);
    state.phase = "inactive";
    state.phaseStartedAt = 0;
    state.movesInWindow = 0;
    state.cursorIndex = 0;
    state.invalidObject = null;
    state.status = message;
    state.feedback = "none";
    state.feedbackUntil = 0;
    save();
    startCycle();
    render();
  }
  function resetStage() {
    startStage(state.stage, `Level ${state.stage} opening restored. ${state.stage === 1 ? "Untimed; dampeners inactive." : "Dampener warning restarted."}`);
  }
  function playAgain() {
    startStage(1, "Both stages reset. Level 1 opening restored.");
  }
  function completeStage() {
    state.stageWon = true;
    state.completedStages[state.stage] = true;
    state.selectedId = null;
    state.phase = state.stage === 2 ? "inactive" : state.phase;
    stopCycle();
    state.feedback = "complete";
    state.feedbackUntil = performance.now() + 1000;
    state.status = state.stage === 1 ? "Level 1 complete. Next level is ready." : "Final victory. Both amphitheater stages are cleared.";
    playCue("complete");
    save();
    render();
    if (state.stage === 2) showResult("victory", "Final victory", "Both stages are complete. All five auxiliary doors are powered.");
  }

  function finalClearanceReason() {
    if (!state.completedStages[1]) return "Level 1 has not been cleared.";
    for (const rail of config().rails) {
      const charges = state.nodes.filter(node => node.rail === rail).map(node => node.charge);
      if (new Set(charges).size !== charges.length) return `Rail ${rail} has identically charged nodes.`;
    }
    const stranded = state.nodes.find(node => !config().goals.includes(node.rail));
    if (stranded) return `${stranded.name} remains on staging Rail ${stranded.rail}.`;
    const unpowered = config().goals.find(rail => !state.chargedRails.has(rail));
    if (unpowered) return `Rail ${unpowered} has not spent a door charge.`;
    if (!state.stageWon) return "Complete every Level 2 rail with a recovery-window move.";
    return "";
  }

  function addEnergyForNewDoors() {
    for (const rail of config().goals) {
      if (state.chargedRails.has(rail) || currentEnergy(rail) < DOOR_COST) continue;
      state.chargedRails.add(rail);
      state.collected += DOOR_COST;
      state.feedbackRail = rail;
      state.feedback = "charge";
      state.feedbackUntil = performance.now() + 850;
    }
  }
  function isOccupied(rail, slot) { return Boolean(occupiedNode(rail, slot)); }
  function tryMove(node, target, targetKey) {
    if (config().dampeners && state.phase !== "recovery") {
      setStatus(state.phase === "active"
        ? "Acoustic dampener active. Wait for recovery."
        : "Dampener warning. Prepare to move in recovery.", "invalid", targetKey);
      return;
    }
    if (config().dampeners && state.movesInWindow < 1) {
      setStatus("Recovery move spent. Wait for the next recovery window.", "invalid", targetKey);
      return;
    }
    if (isOccupied(target.rail, target.slot)) {
      setStatus("Slot occupied. Choose an empty slot.", "invalid", targetKey);
      return;
    }
    if (state.nodes.some(other => other.id !== node.id && other.rail === target.rail && other.charge === node.charge)) {
      setStatus(`Rail ${target.rail} already carries an identically charged node.`, "invalid", targetKey);
      return;
    }
    if (node.rail === target.rail && node.slot === target.slot) return;

    node.rail = target.rail;
    node.slot = target.slot;
    state.selectedId = null;
    state.invalidObject = null;
    clearResult();
    if (config().dampeners) state.movesInWindow -= 1;
    addEnergyForNewDoors();
    playCue("valid");
    state.status = `Node routed. Collector holds ${state.collected} of ${getHeatTarget()} heat.`;
    state.feedback = state.feedback === "charge" ? "charge" : "success";
    if (solved()) completeStage();
    else if (config().dampeners && state.movesInWindow === 0) setPhase("warning");
    else render();
    save();
  }

  function handleObject(object) {
    if (!object) return;
    if (state.stageWon) return;
    if (object.kind === "node") {
      if (state.selectedId === object.id) {
        state.selectedId = null;
        setStatus("Selection cleared.");
      } else {
        state.selectedId = object.id;
        const node = state.nodes.find(item => item.id === object.id);
        setStatus(`${node.name} selected. Choose an empty slot.`);
      }
      state.cursorIndex = Math.max(0, state.pointerObjects.findIndex(item => item.id === object.id));
      render();
      return;
    }
    if (object.kind === "slot" && state.selectedId) {
      const node = state.nodes.find(item => item.id === state.selectedId);
      tryMove(node, object, object.id);
    }
  }
  function canvasCoordinates(event) {
    const bounds = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - bounds.left) * WIDTH / bounds.width,
      y: (event.clientY - bounds.top) * HEIGHT / bounds.height
    };
  }
  function hitTest(point) {
    const objects = sceneObjects();
    for (const object of objects) {
      if (point.x >= object.rect.x && point.x <= object.rect.x + object.rect.width
        && point.y >= object.rect.y && point.y <= object.rect.y + object.rect.height) return object;
    }
    return null;
  }
  function keyboardMove(direction) {
    const targets = sceneObjects();
    if (!targets.length) return;
    state.cursorIndex = (state.cursorIndex + direction + targets.length) % targets.length;
    render();
  }
  function keyboardActivate() {
    const target = sceneObjects()[state.cursorIndex];
    if (target) handleObject(target);
  }
  function checkClearance() {
    const reason = finalClearanceReason();
    if (reason) showResult("loss", "Clearance denied", reason);
    else completeStage();
  }

  canvas.addEventListener("pointerdown", event => {
    if (event.isTrusted) unlockAudio();
    canvas.focus({ preventScroll: true });
    const point = canvasCoordinates(event);
    const object = hitTest(point);
    state.pointerObjects = sceneObjects();
    handleObject(object);
  });
  document.addEventListener("pointerdown", event => {
    if (event.isTrusted && event.target !== muteButton) unlockAudio();
  }, true);
  canvas.addEventListener("keydown", event => {
    const directions = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
    if (Object.prototype.hasOwnProperty.call(directions, event.key)) {
      event.preventDefault();
      keyboardMove(directions[event.key]);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      keyboardActivate();
    } else if (event.key === "Escape") {
      state.selectedId = null;
      setStatus("Selection cleared.");
    }
  });
  document.addEventListener("keydown", event => {
    if (event.key.toLowerCase() === "r" && !event.altKey && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
      resetStage();
      return;
    }
    if (event.isTrusted && !state.muted) unlockAudio();
  });
  window.addEventListener("blur", () => {
    state.selectedId = null;
    render();
  });
  nextButton.addEventListener("click", () => {
    if (state.stage === 1 && state.stageWon) startStage(2, "Level 2 ready. Watch the warning and move during recovery.");
  });
  retryButton.addEventListener("click", resetStage);
  playAgainButton.addEventListener("click", playAgain);
  resultAction.addEventListener("click", () => {
    if (state.result === "victory") playAgain();
    else resetStage();
  });
  checkButton.addEventListener("click", checkClearance);
  muteButton.addEventListener("click", () => {
    state.muted = !state.muted;
    muteButton.setAttribute("aria-pressed", String(state.muted));
    muteButton.textContent = state.muted ? "Sound off" : "Sound on";
    if (audioGain && audioContext) audioGain.gain.setTargetAtTime(state.muted ? 0 : .08, audioContext.currentTime, .01);
  });

  function resizeCanvas() {
    const bounds = canvas.getBoundingClientRect();
    const ratio = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
    canvas.width = Math.round(bounds.width * ratio);
    canvas.height = Math.round(bounds.width * HEIGHT / WIDTH * ratio);
    ctx.setTransform(canvas.width / WIDTH, 0, 0, canvas.height / HEIGHT, 0, 0);
    render();
  }
  window.addEventListener("resize", resizeCanvas);
  prefersReducedMotion.addEventListener?.("change", render);

  function snapshot() {
    return {
      stage: state.stage,
      phase: state.phase,
      stageWon: state.stageWon,
      result: state.result,
      collected: state.collected,
      spentRails: [...state.chargedRails],
      completedStages: { ...state.completedStages },
      selectedId: state.selectedId,
      cursorIndex: state.cursorIndex,
      timerActive: state.intervalId !== null,
      timerStarts: state.timerStarts,
      level: config().name,
      nodes: state.nodes.map(node => ({ id: node.id, rail: node.rail, slot: node.slot, charge: node.charge })),
      objects: sceneObjects().map(({ kind, id, rail, slot, rect }) => ({ kind, id, rail, slot, ...rect }))
    };
  }
  window.MarimbaThermopile = Object.freeze({ getSnapshot: snapshot });

  state.nodes = cloneOpening();
  if (!restore()) {
    state.stage = 1;
    buildOpening();
    state.status = "Level 1 ready. Pair cooling nodes with embers.";
    state.result = "none";
    save();
  }
  if (state.stage === 2 && !state.stageWon) startCycle();
  resizeCanvas();
  render();
})();
