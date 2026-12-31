(() => {
  "use strict";

  const WIDTH = 960;
  const HEIGHT = 500;
  const DOOR_COST = 4;
  const REFERENCE_GRADIENT = 30;
  const SAVE_KEY = "marimba-thermopile.static-release.v1";
  const PHASES = ["warning", "active", "recovery"];
  const DURATIONS = { warning: 2200, active: 3000, recovery: 1800 };
  const COLORS = {
    background: "#151d1d",
    panel: "#192321",
    rail: "#33433e",
    slot: "#202b28",
    text: "#e8e6d8",
    muted: "#a6b0a7",
    ember: "#ffad55",
    cool: "#70d8d0",
    green: "#b8e59e",
    red: "#ff7777"
  };
  const LEVELS = {
    1: {
      name: "Level 1 · Intro",
      goalRails: ["A", "B"],
      railIds: ["A", "B", "C"],
      nodes: [
        { id: "ember-a", name: "Ember I", charge: "ember", temp: 80, rail: "A", slot: 0 },
        { id: "ember-b", name: "Ember II", charge: "ember", temp: 80, rail: "B", slot: 0 },
        { id: "cooling-a", name: "Cooling I", charge: "cooling", temp: 20, rail: "B", slot: 1 },
        { id: "cooling-b", name: "Cooling II", charge: "cooling", temp: 20, rail: "C", slot: 0 }
      ]
    },
    2: {
      name: "Level 2 · Advanced",
      goalRails: ["A", "B", "C"],
      railIds: ["A", "B", "C", "D"],
      nodes: [
        { id: "ember-a", name: "Ember I", charge: "ember", temp: 80, rail: "A", slot: 0 },
        { id: "ember-b", name: "Ember II", charge: "ember", temp: 80, rail: "B", slot: 0 },
        { id: "ember-c", name: "Ember III", charge: "ember", temp: 80, rail: "D", slot: 0 },
        { id: "cooling-a", name: "Cooling I", charge: "cooling", temp: 20, rail: "B", slot: 1 },
        { id: "cooling-b", name: "Cooling II", charge: "cooling", temp: 20, rail: "C", slot: 0 },
        { id: "cooling-c", name: "Cooling III", charge: "cooling", temp: 20, rail: "D", slot: 1 }
      ]
    }
  };

  const canvas = document.querySelector("#scene");
  const ctx = canvas.getContext("2d");
  const statusElement = document.querySelector("#status");
  const liveFeedback = document.querySelector("#live-feedback");
  const stageLabel = document.querySelector("#stage-label");
  const collectorValue = document.querySelector("#collector-value");
  const doorValue = document.querySelector("#door-value");
  const phaseValue = document.querySelector("#phase-value");
  const phaseMeter = document.querySelector("#phase-meter");
  const phaseFill = document.querySelector("#phase-fill");
  const retryButton = document.querySelector("#retry-button");
  const nextButton = document.querySelector("#next-button");
  const checkButton = document.querySelector("#check-button");
  const resultButton = document.querySelector("#result-button");
  const muteButton = document.querySelector("#mute-button");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  let currentLevel = 1;
  let nodes = [];
  let selectedNodeId = null;
  let completedStages = { 1: false, 2: false };
  let result = "none";
  let phase = "inactive";
  let phaseStartedAt = 0;
  let phaseTimer = null;
  let chargedRails = new Set();
  let harvestedHeat = 0;
  let activeTarget = "";
  let sceneTargets = [];
  let invalidTarget = "";
  let invalidUntil = 0;
  let successUntil = 0;
  let animationUntil = 0;
  let animationFrame = 0;
  let audioContext = null;
  let masterGain = null;
  let audioReady = false;
  let muted = false;

  function cloneOpening(level = currentLevel) {
    return LEVELS[level].nodes.map(node => ({ ...node }));
  }

  function level() {
    return LEVELS[currentLevel];
  }

  function integratedHeat(railNodes) {
    if (railNodes.length !== 2) return 0;
    const ember = railNodes.find(node => node.charge === "ember");
    const cooling = railNodes.find(node => node.charge === "cooling");
    if (!ember || !cooling) return 0;
    return Math.floor(2 * Math.abs(ember.temp - cooling.temp) / REFERENCE_GRADIENT);
  }

  function nodesOnRail(railId) {
    return nodes.filter(node => node.rail === railId);
  }

  function initializeEnergy() {
    chargedRails = new Set();
    harvestedHeat = 0;
    for (const railId of level().goalRails) {
      const heat = integratedHeat(nodesOnRail(railId));
      if (heat >= DOOR_COST) {
        chargedRails.add(railId);
        harvestedHeat += heat;
      }
    }
  }

  function spendNewDoorCharges() {
    const newlyPowered = [];
    for (const railId of level().goalRails) {
      if (chargedRails.has(railId)) continue;
      const heat = integratedHeat(nodesOnRail(railId));
      if (heat < DOOR_COST) continue;
      chargedRails.add(railId);
      harvestedHeat += heat;
      newlyPowered.push(railId);
    }
    return newlyPowered;
  }

  function isSolved() {
    return level().goalRails.every(railId => {
      const pair = nodesOnRail(railId);
      return pair.length === 2 && pair.some(node => node.charge === "ember")
        && pair.some(node => node.charge === "cooling") && chargedRails.has(railId);
    }) && nodes.every(node => level().goalRails.includes(node.rail));
  }

  function canvasScale() {
    const bounds = canvas.getBoundingClientRect();
    return { x: bounds.width / WIDTH, y: bounds.height / HEIGHT };
  }

  function layout() {
    const gap = 14;
    const margin = 24;
    const railWidth = (WIDTH - margin * 2 - gap * (level().railIds.length - 1)) / level().railIds.length;
    const result = [];
    level().railIds.forEach((railId, index) => {
      const x = margin + index * (railWidth + gap);
      const slots = [142, 257].map((y, slot) => ({
        rail: railId,
        slot,
        x: x + 12,
        y,
        width: railWidth - 24,
        height: 92
      }));
      result.push({ railId, x, width: railWidth, y: 92, height: 286, slots });
    });
    return result;
  }

  function targetIdForSlot(railId, slot) {
    return `slot:${railId}:${slot}`;
  }

  function computeTargets() {
    const targets = [];
    for (const rail of layout()) {
      for (const slot of rail.slots) {
        const node = nodes.find(item => item.rail === rail.railId && item.slot === slot.slot);
        if (node) {
          targets.push({
            id: `node:${node.id}`,
            type: "node",
            node,
            rect: { x: slot.x + 7, y: slot.y + 8, width: slot.width - 14, height: slot.height - 16 }
          });
        } else {
          targets.push({
            id: targetIdForSlot(rail.railId, slot.slot),
            type: "slot",
            rail: rail.railId,
            slot: slot.slot,
            rect: slot
          });
        }
      }
    }
    sceneTargets = targets;
  }

  function drawText(text, x, y, font, color, align = "left") {
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = "middle";
    ctx.fillText(text, x, y);
  }

  function roundedRect(x, y, width, height, radius, fill, stroke, lineWidth = 1) {
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, radius);
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lineWidth;
      ctx.stroke();
    }
  }

  function drawNode(target) {
    const { node, rect } = target;
    const selected = selectedNodeId === node.id;
    const focused = activeTarget === target.id;
    const isInvalid = invalidTarget === target.id && performance.now() < invalidUntil;
    roundedRect(rect.x, rect.y, rect.width, rect.height, 9,
      node.charge === "ember" ? "#55391f" : "#1d4643",
      isInvalid ? COLORS.red : selected || focused ? "#f5f2d8" : node.charge === "ember" ? COLORS.ember : COLORS.cool,
      selected || focused || isInvalid ? 3 : 1.5);
    const centerX = rect.x + 36;
    const centerY = rect.y + rect.height / 2;
    ctx.beginPath();
    if (node.charge === "ember") {
      ctx.arc(centerX, centerY, 20, 0, Math.PI * 2);
    } else {
      ctx.moveTo(centerX, centerY - 23);
      ctx.lineTo(centerX + 23, centerY);
      ctx.lineTo(centerX, centerY + 23);
      ctx.lineTo(centerX - 23, centerY);
      ctx.closePath();
    }
    ctx.fillStyle = node.charge === "ember" ? COLORS.ember : COLORS.cool;
    ctx.fill();
    ctx.strokeStyle = "#13201d";
    ctx.lineWidth = 2;
    ctx.stroke();
    drawText(node.charge === "ember" ? "+" : "−", centerX, centerY + 1, "bold 21px Segoe UI", "#16201d", "center");
    drawText(node.name, rect.x + 68, centerY - 8, "bold 13px Segoe UI", COLORS.text);
    drawText(`${node.temp}°C · 2 cap`, rect.x + 68, centerY + 12, "12px Consolas, monospace", COLORS.muted);
    if (selected) drawText("SELECTED", rect.x + rect.width - 10, centerY, "bold 9px Consolas, monospace", COLORS.green, "right");
  }

  function drawScene() {
    const scale = canvasScale();
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    const desiredWidth = Math.round(WIDTH * dpr);
    const desiredHeight = Math.round(HEIGHT * dpr);
    if (canvas.width !== desiredWidth || canvas.height !== desiredHeight) {
      canvas.width = desiredWidth;
      canvas.height = desiredHeight;
    }
    ctx.setTransform(canvas.width / WIDTH, 0, 0, canvas.height / HEIGHT, 0, 0);
    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    ctx.fillStyle = COLORS.background;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    drawText(currentLevel === 1 ? "TWO-NODE THERMOPILE" : "ADVANCED MULTI-NODE THERMOPILE", 24, 34, "bold 13px Consolas, monospace", COLORS.muted);
    drawText(currentLevel === 1 ? "60°C gradient · dampeners inactive" : "One move per recovery · same-charge rail collisions forbidden", WIDTH - 24, 34, "12px Segoe UI", COLORS.muted, "right");

    for (const rail of layout()) {
      const connected = rail.railId !== "D" && nodesOnRail(rail.railId).length === 2
        && nodesOnRail(rail.railId).some(node => node.charge === "ember")
        && nodesOnRail(rail.railId).some(node => node.charge === "cooling");
      const charged = chargedRails.has(rail.railId);
      roundedRect(rail.x, rail.y, rail.width, rail.height, 12,
        charged ? "#1c2b21" : COLORS.panel,
        charged ? COLORS.green : COLORS.rail, charged ? 2 : 1);
      drawText(`RAIL ${rail.railId}`, rail.x + 14, rail.y + 22, "bold 12px Consolas, monospace", COLORS.text);
      drawText(charged ? "CHARGE SPENT" : connected ? "PAIR READY" : "THERMAL RAIL",
        rail.x + rail.width - 12, rail.y + 22, "9px Consolas, monospace",
        charged ? COLORS.green : connected ? COLORS.ember : COLORS.muted, "right");
      for (const slot of rail.slots) {
        const node = nodes.find(item => item.rail === rail.railId && item.slot === slot.slot);
        const target = sceneTargets.find(item => item.type === (node ? "node" : "slot")
          && (node ? item.node.id === node.id : item.rail === rail.railId && item.slot === slot.slot));
        if (node && target) {
          drawNode(target);
        } else {
          const targetId = targetIdForSlot(rail.railId, slot.slot);
          const focused = activeTarget === targetId;
          const invalid = invalidTarget === targetId && performance.now() < invalidUntil;
          roundedRect(slot.x, slot.y, slot.width, slot.height, 9,
            selectedNodeId ? "#24352f" : COLORS.slot,
            invalid ? COLORS.red : focused ? "#f5f2d8" : "#42524b",
            invalid || focused ? 3 : 1);
          drawText(selectedNodeId ? "PLACE SELECTED NODE" : "EMPTY SLOT",
            slot.x + slot.width / 2, slot.y + slot.height / 2, "11px Consolas, monospace", selectedNodeId ? COLORS.green : COLORS.muted, "center");
        }
      }
    }

    roundedRect(24, 402, WIDTH - 48, 70, 10, "#192321", "#40504a");
    drawText("THERMAL COLLECTOR", 42, 426, "bold 12px Consolas, monospace", COLORS.text);
    drawText(`${harvestedHeat} / ${level().goalRails.length * DOOR_COST} HEAT`, 42, 451, "bold 16px Consolas, monospace", COLORS.cool);
    drawText("DOOR CHARGES", 330, 426, "bold 12px Consolas, monospace", COLORS.text);
    drawText(`${chargedRails.size} / ${level().goalRails.length} SPENT`, 330, 451, "bold 16px Consolas, monospace", COLORS.green);
    drawText(phase === "inactive" ? "DAMPENERS OFF" : `DAMPENER ${phase.toUpperCase()}`,
      WIDTH - 42, 438, "bold 13px Consolas, monospace",
      phase === "warning" ? COLORS.ember : phase === "active" ? COLORS.red : COLORS.muted, "right");

    if (result === "victory" || result === "loss" || result === "stage-clear") {
      const color = result === "loss" ? COLORS.red : COLORS.green;
      roundedRect(286, 183, 388, 108, 14, "#111918ee", color, 3);
      drawText(result === "victory" ? "BOTH STAGES CLEARED" : result === "stage-clear" ? "TUTORIAL CLEARED" : "CLEARANCE DENIED",
        WIDTH / 2, 222, "bold 19px Segoe UI", color, "center");
      const prompt = result === "victory" ? "Play again to reset both levels" : result === "stage-clear" ? "Next level is ready" : "Retry the stage or correct the layout";
      drawText(prompt, WIDTH / 2, 256, "13px Segoe UI", COLORS.text, "center");
    }

    if (animationUntil > performance.now() && !reducedMotion.matches) {
      const progress = 1 - (animationUntil - performance.now()) / 650;
      const source = layout().find(rail => rail.railId === animationRail)?.slots[1];
      if (source) {
        ctx.strokeStyle = COLORS.green;
        ctx.lineWidth = 3;
        ctx.globalAlpha = Math.max(.15, 1 - progress);
        ctx.beginPath();
        ctx.moveTo(source.x + source.width / 2, source.y + source.height / 2);
        ctx.quadraticCurveTo(WIDTH / 2, 370 - 35, WIDTH / 2, 402);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      if (!animationFrame) animationFrame = requestAnimationFrame(() => {
        animationFrame = 0;
        drawScene();
      });
    }
  }

  let animationRail = "";

  function setStatus(message, kind = "") {
    statusElement.textContent = message;
    liveFeedback.textContent = message;
    if (kind) statusElement.dataset.kind = kind;
    else statusElement.removeAttribute("data-kind");
  }

  function updateHud() {
    stageLabel.textContent = level().name;
    collectorValue.textContent = `${harvestedHeat} / ${level().goalRails.length * DOOR_COST} heat`;
    doorValue.textContent = `${chargedRails.size} / ${level().goalRails.length} powered`;
    phaseValue.dataset.phase = phase;
    if (phase === "inactive") {
      phaseValue.textContent = "Inactive";
      phaseMeter.hidden = true;
    } else {
      const duration = DURATIONS[phase];
      const remaining = Math.max(0, duration - (Date.now() - phaseStartedAt));
      phaseValue.textContent = `${phase[0].toUpperCase()}${phase.slice(1)} · ${(remaining / 1000).toFixed(1)}s`;
      phaseMeter.hidden = false;
      phaseMeter.dataset.phase = phase;
      phaseFill.style.transform = `scaleX(${remaining / duration})`;
    }
    nextButton.hidden = !(currentLevel === 1 && result === "stage-clear");
    checkButton.hidden = currentLevel !== 2 || result !== "none";
    resultButton.hidden = result === "none" || result === "stage-clear";
    resultButton.textContent = result === "victory" ? "Play again" : result === "stage-clear" ? "Next level" : "Retry level";
    resultButton.dataset.result = result;
    retryButton.disabled = result === "victory";
    computeTargets();
    drawScene();
  }

  function save() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({
        version: 1,
        level: currentLevel,
        nodes: nodes.map(({ id, rail, slot }) => ({ id, rail, slot })),
        stages: completedStages,
        chargedRails: [...chargedRails],
        harvestedHeat,
        result
      }));
    } catch (error) {
      setStatus("Local save unavailable. Current play will continue in this tab.", "invalid");
    }
  }

  function restore() {
    let data;
    try {
      const saved = localStorage.getItem(SAVE_KEY);
      if (!saved) return false;
      data = JSON.parse(saved);
    } catch {
      setStatus("Saved game could not be read; starting a fresh Level 1.", "invalid");
      return false;
    }
    if (!data || data.version !== 1 || ![1, 2].includes(data.level)
      || !Array.isArray(data.nodes) || !Array.isArray(data.chargedRails)
      || !Number.isInteger(data.harvestedHeat) || !["none", "stage-clear", "victory", "loss"].includes(data.result)
      || !data.stages || typeof data.stages[1] !== "boolean" || typeof data.stages[2] !== "boolean") {
      setStatus("Saved game is inconsistent; starting a fresh Level 1.", "invalid");
      return false;
    }
    const config = LEVELS[data.level];
    if (data.nodes.length !== config.nodes.length || (data.level === 2 && !data.stages[1])) {
      setStatus("Saved layout is inconsistent; starting a fresh Level 1.", "invalid");
      return false;
    }
    const restored = cloneOpening(data.level);
    const ids = new Set();
    const positions = new Set();
    for (const savedNode of data.nodes) {
      const node = restored.find(item => item.id === savedNode.id);
      const key = `${savedNode.rail}:${savedNode.slot}`;
      if (!node || ids.has(savedNode.id) || !config.railIds.includes(savedNode.rail)
        || ![0, 1].includes(savedNode.slot) || positions.has(key)) return false;
      node.rail = savedNode.rail;
      node.slot = savedNode.slot;
      ids.add(savedNode.id);
      positions.add(key);
    }
    currentLevel = data.level;
    nodes = restored;
    completedStages = { 1: data.stages[1], 2: data.stages[2] };
    chargedRails = new Set(data.chargedRails);
    harvestedHeat = data.harvestedHeat;
    result = data.result;
    if (data.level === 1 && isSolved() !== completedStages[1]) return false;
    if (data.level === 2 && isSolved() !== completedStages[2]) return false;
    if (result === "victory" && (!completedStages[1] || !completedStages[2])) return false;
    phase = "inactive";
    return true;
  }

  function stopDampenerCycle() {
    if (phaseTimer !== null) {
      window.clearInterval(phaseTimer);
      phaseTimer = null;
    }
  }

  function enterPhase(nextPhase) {
    phase = nextPhase;
    phaseStartedAt = Date.now();
    if (phase === "warning") {
      playCue("warning");
      setStatus("Warning: dampener activates in 2.2 seconds. Prepare your move.");
    }
    updateHud();
  }

  function tickDampenerCycle() {
    if (currentLevel !== 2 || result !== "none") {
      stopDampenerCycle();
      return;
    }
    while (Date.now() - phaseStartedAt >= DURATIONS[phase]) {
      const next = PHASES[(PHASES.indexOf(phase) + 1) % PHASES.length];
      phaseStartedAt += DURATIONS[phase];
      phase = next;
      if (phase === "warning") {
        playCue("warning");
        setStatus("Warning: dampener activates in 2.2 seconds. Prepare your move.");
      }
    }
    updateHud();
  }

  function startDampenerCycle() {
    stopDampenerCycle();
    if (currentLevel !== 2 || result !== "none") return;
    enterPhase("warning");
    phaseTimer = window.setInterval(tickDampenerCycle, 50);
  }

  function unlockAudio() {
    if (!audioContext) {
      if (!window.AudioContext) return;
      audioContext = new AudioContext();
      masterGain = audioContext.createGain();
      masterGain.gain.value = muted ? 0 : .12;
      masterGain.connect(audioContext.destination);
    }
    audioReady = true;
    audioContext.resume().catch(() => setStatus("Audio could not start; visual cues remain enabled."));
  }

  function playCue(kind) {
    if (!audioReady || muted || !audioContext || !masterGain) return;
    const notes = {
      valid: [[660, 0, .09, "sine"], [880, .07, .12, "sine"]],
      warning: [[220, 0, .14, "triangle"], [185, .17, .14, "triangle"]],
      complete: [[523, 0, .15, "sine"], [659, .12, .15, "sine"], [784, .24, .24, "sine"]]
    }[kind];
    for (const [frequency, offset, duration, type] of notes) {
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      const at = audioContext.currentTime + offset;
      oscillator.type = type;
      oscillator.frequency.setValueAtTime(frequency, at);
      gain.gain.setValueAtTime(.0001, at);
      gain.gain.exponentialRampToValueAtTime(.25, at + .012);
      gain.gain.exponentialRampToValueAtTime(.0001, at + duration);
      oscillator.connect(gain);
      gain.connect(masterGain);
      oscillator.start(at);
      oscillator.stop(at + duration + .01);
    }
  }

  function showInvalid(target, message) {
    invalidTarget = target ? target.id : "";
    invalidUntil = performance.now() + 700;
    setStatus(message, "invalid");
    drawScene();
  }

  function setResult(nextResult, message) {
    result = nextResult;
    selectedNodeId = null;
    if (nextResult === "stage-clear") completedStages[1] = true;
    if (nextResult === "victory") completedStages[2] = true;
    stopDampenerCycle();
    setStatus(message, nextResult === "loss" ? "invalid" : "success");
    if (nextResult === "victory" || nextResult === "stage-clear") playCue("complete");
    save();
    updateHud();
  }

  function resetStage(message) {
    stopDampenerCycle();
    if (currentLevel === 1) completedStages = { 1: false, 2: false };
    else completedStages[2] = false;
    nodes = cloneOpening();
    initializeEnergy();
    selectedNodeId = null;
    result = "none";
    phase = "inactive";
    activeTarget = "";
    invalidTarget = "";
    const resetMessage = message || (currentLevel === 1
      ? "Level 1 restarted. Pair cooling nodes with embers; dampeners are inactive."
      : "Level 2 restarted. Watch for the warning and move during recovery.");
    setStatus(resetMessage);
    save();
    updateHud();
    if (currentLevel === 2) {
      startDampenerCycle();
      setStatus(resetMessage);
    }
  }

  function startNextLevel() {
    if (currentLevel !== 1 || result !== "stage-clear" || !completedStages[1]) return;
    currentLevel = 2;
    nodes = cloneOpening();
    initializeEnergy();
    result = "none";
    selectedNodeId = null;
    phase = "inactive";
    setStatus("Level 2 ready. Move only during recovery; avoid same-charge rail collisions.");
    save();
    updateHud();
    startDampenerCycle();
  }

  function retryCurrentLevel() {
    resetStage(currentLevel === 1
      ? "Level 1 restarted at its opening layout."
      : "Level 2 restarted; the tutorial remains cleared.");
  }

  function playAgain() {
    stopDampenerCycle();
    currentLevel = 1;
    completedStages = { 1: false, 2: false };
    nodes = cloneOpening();
    initializeEnergy();
    selectedNodeId = null;
    result = "none";
    phase = "inactive";
    setStatus("Play again: both stages reset to the Level 1 opening.");
    save();
    updateHud();
  }

  function finalClearanceReason() {
    if (!completedStages[1]) return "Level 1 is not cleared; power both tutorial doors first.";
    for (const railId of level().railIds) {
      const charges = nodesOnRail(railId).map(node => node.charge);
      if (new Set(charges).size !== charges.length) {
        return `Rail ${railId} has two identically charged nodes; move one to a different rail.`;
      }
    }
    const stranded = nodes.find(node => !level().goalRails.includes(node.rail));
    if (stranded) return `${stranded.name} remains on Rail ${stranded.rail}; route every node onto a powered door rail.`;
    for (const railId of level().goalRails) {
      const pair = nodesOnRail(railId);
      if (pair.length !== 2 || !pair.some(node => node.charge === "ember") || !pair.some(node => node.charge === "cooling")) {
        return `Rail ${railId} needs exactly one ember and one cooling node.`;
      }
      if (!chargedRails.has(railId)) return `Rail ${railId} has not spent its door charge.`;
    }
    return null;
  }

  function attemptMove(railId, slot) {
    const target = sceneTargets.find(item => item.type === "slot" && item.rail === railId && item.slot === slot);
    if (!selectedNodeId) {
      showInvalid(target, "Select a node before choosing an empty slot.");
      return;
    }
    if (currentLevel === 2 && phase !== "recovery") {
      showInvalid(target, phase === "active"
        ? "Dampener active: hold position until recovery."
        : "Dampener warning: wait for the recovery window.");
      return;
    }
    if (nodes.some(node => node.rail === railId && node.slot === slot)) {
      showInvalid(target, "That slot is occupied. Choose an empty slot.");
      return;
    }
    const moving = nodes.find(node => node.id === selectedNodeId);
    if (nodes.some(node => node.id !== moving.id && node.rail === railId && node.charge === moving.charge)) {
      showInvalid(target, `Rail ${railId} already carries an identically charged node.`);
      return;
    }

    moving.rail = railId;
    moving.slot = slot;
    selectedNodeId = null;
    activeTarget = "";
    const newlyPowered = spendNewDoorCharges();
    if (currentLevel === 1 && isSolved()) {
      setResult("stage-clear", "Level 1 cleared. Next level is ready.");
      return;
    }
    if (currentLevel === 2 && isSolved()) {
      const reason = finalClearanceReason();
      if (reason) {
        setResult("loss", reason);
        return;
      }
      setResult("victory", "Both stages cleared. Every auxiliary door is powered.");
      return;
    }
    if (newlyPowered.length) {
      animationRail = newlyPowered[0];
      successUntil = performance.now() + 850;
      animationUntil = successUntil;
      setStatus(`Rail ${newlyPowered[0]} integrated a 60°C gradient and spent one door charge.`, "success");
      playCue("valid");
    } else {
      setStatus("Valid move. Node routed to its new rail.", "success");
      playCue("valid");
    }
    if (currentLevel === 2) {
      phase = "warning";
      phaseStartedAt = Date.now();
    }
    save();
    updateHud();
  }

  function activateTarget(target) {
    if (!target) return;
    if (target.type === "node") {
      if (result !== "none") return;
      selectedNodeId = selectedNodeId === target.node.id ? null : target.node.id;
      activeTarget = selectedNodeId
        ? `slot:${layout().flatMap(rail => rail.slots).find(slot =>
          !nodes.some(node => node.rail === slot.rail && node.slot === slot.slot)
        )?.rail || ""}:${layout().flatMap(rail => rail.slots).find(slot =>
          !nodes.some(node => node.rail === slot.rail && node.slot === slot.slot)
        )?.slot ?? 0}`
        : "";
      setStatus(selectedNodeId
        ? `${target.node.name} selected. Choose an empty destination slot.`
        : "Selection cleared.");
      updateHud();
      return;
    }
    attemptMove(target.rail, target.slot);
  }

  function pointInRect(x, y, rect) {
    return x >= rect.x && x <= rect.x + rect.width && y >= rect.y && y <= rect.y + rect.height;
  }

  canvas.addEventListener("pointerdown", event => {
    unlockAudio();
    canvas.focus({ preventScroll: true });
    const bounds = canvas.getBoundingClientRect();
    const x = (event.clientX - bounds.left) * WIDTH / bounds.width;
    const y = (event.clientY - bounds.top) * HEIGHT / bounds.height;
    const nodeTarget = sceneTargets.find(target => target.type === "node" && pointInRect(x, y, target.rect));
    if (nodeTarget) {
      activateTarget(nodeTarget);
      return;
    }
    const slotTarget = sceneTargets.find(target => target.type === "slot" && pointInRect(x, y, target.rect));
    if (slotTarget) activateTarget(slotTarget);
  });

  canvas.addEventListener("keydown", event => {
    unlockAudio();
    if (event.key === "ArrowRight" || event.key === "ArrowDown" || event.key === "ArrowLeft" || event.key === "ArrowUp") {
      if (!sceneTargets.length) return;
      event.preventDefault();
      const delta = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : -1;
      const index = sceneTargets.findIndex(target => target.id === activeTarget);
      activeTarget = sceneTargets[(index + delta + sceneTargets.length) % sceneTargets.length].id;
      drawScene();
      return;
    }
    if (event.key === "Enter" || event.code === "Space") {
      event.preventDefault();
      if (event.repeat) return;
      activateTarget(sceneTargets.find(target => target.id === activeTarget));
    }
  });

  document.addEventListener("keydown", event => {
    if (event.code !== "KeyR" || event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    retryCurrentLevel();
  });

  retryButton.addEventListener("click", retryCurrentLevel);
  nextButton.addEventListener("click", startNextLevel);
  checkButton.addEventListener("click", () => {
    if (currentLevel !== 2 || result !== "none") return;
    const reason = finalClearanceReason();
    if (reason) setResult("loss", reason);
    else setResult("victory", "Both stages cleared. Every auxiliary door is powered.");
  });
  resultButton.addEventListener("click", () => {
    if (result === "stage-clear") startNextLevel();
    else if (result === "victory") playAgain();
    else if (result === "loss") retryCurrentLevel();
  });
  muteButton.addEventListener("click", () => {
    muted = !muted;
    muteButton.textContent = muted ? "Sound off" : "Sound on";
    muteButton.setAttribute("aria-pressed", String(muted));
    if (masterGain && audioContext) masterGain.gain.setTargetAtTime(muted ? 0 : .12, audioContext.currentTime, .01);
    if (!muted) unlockAudio();
  });
  window.addEventListener("blur", () => {
    selectedNodeId = null;
    drawScene();
  });
  window.addEventListener("resize", drawScene);

  nodes = cloneOpening();
  initializeEnergy();
  if (restore()) setStatus("Saved game resumed. Select a node to continue.");
  updateHud();
  if (currentLevel === 2 && result === "none") startDampenerCycle();
})();