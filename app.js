(function () {
  "use strict";

  const presets = {
    water: { name: "Water", composition: "H₂O", density: 998, viscosity: 0.001, color: "#32d9ef" },
    oil: { name: "Oil", composition: "triglycerides", density: 910, viscosity: 0.08, color: "#f1aa43" },
    honey: { name: "Honey", composition: "sugar solution", density: 1420, viscosity: 10, color: "#b86f18" },
    ethanol: { name: "Ethanol", composition: "C₂H₅OH", density: 789, viscosity: 0.0012, color: "#a9d8eb" },
    glycerol: { name: "Glycerol", composition: "C₃H₈O₃", density: 1260, viscosity: 1.4, color: "#b798ef" },
    seawater: { name: "Seawater", composition: "saline", density: 1025, viscosity: 0.00108, color: "#4b9de6" },
    milk: { name: "Milk", composition: "emulsion", density: 1030, viscosity: 0.002, color: "#e5e3c9" }
  };
  const WATER_PROPERTY_SAMPLES = [
    { temperatureC: 10, density: 999.70, viscosity: 0.0013060 },
    { temperatureC: 20, density: 998.21, viscosity: 0.0010016 },
    { temperatureC: 25, density: 997.05, viscosity: 0.0008900 },
    { temperatureC: 30, density: 995.65, viscosity: 0.0007972 },
    { temperatureC: 40, density: 992.22, viscosity: 0.0006527 }
  ];
  const MAX_VELOCITY_MPS = 3; // Verify this alert limit for the intended apparatus.
  const MAX_GLASS_PIPE_PRESSURE_DROP_PA = 100000; // Provisional: verify against the pipe manufacturer's rating.
  const REYNOLDS_GAUGE_MAX = 2000000;
  let density = presets.water.density;
  let activePreset = "water";
  let densityPresetName = presets.water.name;
  let activeFluid = presets.water;
  let activeFluidKey = "water";
  let selectedTemperatureC = 20;
  let transferDirection = "forward";

  const flowInput = document.querySelector("#flow-rate");
  const diameterInput = document.querySelector("#diameter");
  const lengthInput = document.querySelector("#pipe-length");
  const roughnessInput = document.querySelector("#roughness");
  const viscosityInput = document.querySelector("#viscosity");
  const temperatureInput = document.querySelector("#temperature");
  const temperatureNote = document.querySelector("#temperature-note");
  const temperatureSources = document.querySelector("#temperature-sources");
  const transfer = { running: true, progress: 0, lastFrame: 0, hasFlowed: false, complete: false, sourceEmpty: false };
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const feedClip = document.querySelector("#feed-clip-rect");
  const feedLevel = document.querySelector("#feed-liquid-level");
  const collectorClip = document.querySelector("#collector-clip-rect");
  const pumpButton = document.querySelector("#pump-button");
  const pumpButtonLabel = document.querySelector("#pump-button-label");
  const pumpSymbol = document.querySelector("#pid-pump");
  const transferHint = document.querySelector("#transfer-hint");
  const transferRateReadout = document.querySelector("#transfer-readout");
  const transferFrom = document.querySelector("#transfer-from");
  const transferTo = document.querySelector("#transfer-to");
  const routeArrow = document.querySelector("#direction-route-arrow");
  const diagramArrow = document.querySelector("#flow-direction-arrow");
  const directionButton = document.querySelector("#direction-button");
  const directionButtonLabel = document.querySelector("#direction-button-label");
  const moreFluidsButton = document.querySelector("#more-fluids-button");
  const moreFluids = document.querySelector("#more-fluids");
  const limitWarning = document.querySelector("#limit-warning");
  const limitWarningList = document.querySelector("#limit-warning-list");
  const mobileLimitIndicator = document.querySelector("#mobile-limit-indicator");
  const mobileWarningBar = document.querySelector("#mobile-warning-bar");
  const correlationNote = document.querySelector("#correlation-note");
  const statusAnnouncer = document.querySelector("#flow-status-announcement");
  let lastFlowStatus = null;
  const calculationDetails = document.querySelector("#calculation-details");
  const challengeAnswer = document.querySelector("#challenge-answer");
  const viscosityMin = 0.0005;
  const viscosityMax = 10;

  function gaugeFraction(reynolds) {
    const boundedReynolds = Math.max(1, Math.min(REYNOLDS_GAUGE_MAX, reynolds));
    return Math.log10(boundedReynolds) / Math.log10(REYNOLDS_GAUGE_MAX);
  }

  function positionGaugeTicks() {
    [
      { reynolds: 1, id: "1" },
      { reynolds: 100, id: "100" },
      { reynolds: 10000, id: "10000" },
      { reynolds: 1000000, id: "1000000" }
    ].forEach(({ reynolds, id }) => {
      document.querySelector(`#gauge-tick-${id}`).style.left = `${gaugeFraction(reynolds) * 100}%`;
    });
  }

  // A native range input is linear, so map its position through log space for viscosity.
  function viscosityFromPosition(position) {
    const fraction = Number(position) / 1000;
    return viscosityMin * Math.pow(viscosityMax / viscosityMin, fraction);
  }

  function positionFromViscosity(value) {
    return (Math.log(value / viscosityMin) / Math.log(viscosityMax / viscosityMin)) * 1000;
  }

  function waterPropertiesAtTemperature(temperatureC) {
    let lower = WATER_PROPERTY_SAMPLES[0];
    let upper = WATER_PROPERTY_SAMPLES[WATER_PROPERTY_SAMPLES.length - 1];
    for (let index = 1; index < WATER_PROPERTY_SAMPLES.length; index += 1) {
      if (temperatureC <= WATER_PROPERTY_SAMPLES[index].temperatureC) {
        lower = WATER_PROPERTY_SAMPLES[index - 1];
        upper = WATER_PROPERTY_SAMPLES[index];
        break;
      }
    }
    const fraction = (temperatureC - lower.temperatureC) / (upper.temperatureC - lower.temperatureC);
    return {
      density: lower.density + fraction * (upper.density - lower.density),
      viscosity: lower.viscosity + fraction * (upper.viscosity - lower.viscosity)
    };
  }

  viscosityInput.min = "0";
  viscosityInput.max = "1000";
  viscosityInput.step = "any";
  viscosityInput.value = String(positionFromViscosity(0.001));

  function applyTemperatureProperties() {
    const properties = waterPropertiesAtTemperature(selectedTemperatureC);
    density = properties.density;
    densityPresetName = `Water at ${selectedTemperatureC} °C`;
    viscosityInput.value = String(positionFromViscosity(properties.viscosity));
  }

  function updateTemperatureControl() {
    const hasTemperatureData = activeFluidKey === "water";
    temperatureInput.disabled = !hasTemperatureData;
    temperatureSources.hidden = !hasTemperatureData;
    temperatureNote.textContent = hasTemperatureData
      ? "Water properties are linearly interpolated from cited near-atmospheric-pressure data (10–40 °C)."
      : `No cited temperature data is configured for ${activeFluid.name}; its preset density and viscosity remain fixed.`;
  }

  function formatViscosity(value) {
    if (value < 0.01) return value.toPrecision(2);
    if (value < 1) return value.toFixed(3).replace(/0+$/, "").replace(/\.$/, "");
    return value.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
  }

  function hideChallengeAnswer() {
    challengeAnswer.hidden = true;
  }

  function renderCalculationDetails(result) {
    const entries = [
      ["Mean velocity, v", result.calculationDetails.velocity],
      ["Reynolds number, Re", result.calculationDetails.reynolds],
      ["Darcy friction factor, f", result.calculationDetails.frictionFactor],
      ["Pressure drop, Δp", result.calculationDetails.pressureDrop]
    ];
    calculationDetails.replaceChildren();
    entries.forEach(([title, detail]) => {
      const card = document.createElement("article");
      card.className = "calculation-item";
      const heading = document.createElement("h3");
      heading.textContent = title;
      const equation = document.createElement("p");
      equation.className = "calculation-equation";
      equation.textContent = detail.equation;
      const substitution = document.createElement("p");
      substitution.className = "calculation-substitution";
      substitution.textContent = detail.substitution;
      card.append(heading, equation, substitution);
      if (detail.method) {
        const method = document.createElement("p");
        method.className = "calculation-method";
        method.textContent = `Correlation for the current regime: ${detail.method}.`;
        card.append(method);
      }
      calculationDetails.append(card);
    });
  }

  function renderLimitWarnings(result) {
    document.querySelector("#velocity-limit-value").textContent = `${MAX_VELOCITY_MPS.toFixed(1)} m/s`;
    document.querySelector("#pressure-limit-value").textContent = `${(MAX_GLASS_PIPE_PRESSURE_DROP_PA / 1000).toFixed(0)} kPa`;
    const messages = [];
    const warningKinds = [];
    if (result.velocity > MAX_VELOCITY_MPS) {
      warningKinds.push("velocity");
      messages.push(`Mean velocity ${result.velocity.toFixed(2)} m/s exceeds the configured ${MAX_VELOCITY_MPS.toFixed(1)} m/s alert limit.`);
    }
    if (result.pressureDropPa > MAX_GLASS_PIPE_PRESSURE_DROP_PA) {
      warningKinds.push("pressure");
      messages.push(`Pressure drop ${(result.pressureDropPa / 1000).toFixed(2)} kPa exceeds the provisional ${(MAX_GLASS_PIPE_PRESSURE_DROP_PA / 1000).toFixed(0)} kPa alert threshold.`);
    }
    limitWarningList.replaceChildren();
    messages.forEach((message) => {
      const item = document.createElement("li");
      item.textContent = message;
      limitWarningList.append(item);
    });
    limitWarning.hidden = messages.length === 0;
    mobileLimitIndicator.hidden = warningKinds.length === 0;
    mobileWarningBar.hidden = warningKinds.length === 0;
    document.documentElement.classList.toggle("has-mobile-limit-warning", warningKinds.length > 0);
    return warningKinds;
  }

  function announceFlowStatus(regime, warningKinds) {
    const warningStatus = warningKinds.join(",");
    if (!lastFlowStatus) {
      lastFlowStatus = { regime, warningStatus };
      return;
    }

    const announcements = [];
    if (regime !== lastFlowStatus.regime) announcements.push(`Flow regime is now ${regime}.`);
    if (warningStatus !== lastFlowStatus.warningStatus) {
      const warningNames = warningKinds.map((kind) => kind === "velocity" ? "velocity" : "pressure-drop");
      announcements.push(warningNames.length
        ? `Operating limits exceeded: ${warningNames.join(" and ")}.`
        : "Operating limits are within configured limits.");
    }
    if (announcements.length) statusAnnouncer.textContent = announcements.join(" ");
    lastFlowStatus = { regime, warningStatus };
  }

  applyTemperatureProperties();
  updateTemperatureControl();

  function renderTransfer() {
    const progress = transfer.progress;
    const sourceProgress = Math.min(1, progress * 2);
    const receiverProgress = Math.max(0, (progress - 0.5) * 2);
    const isForward = transferDirection === "forward";
    const feedTop = isForward
      ? 110 + sourceProgress * 130
      : 240 - receiverProgress * 130;
    const collectorTop = isForward
      ? 231 - receiverProgress * 72
      : 159 + sourceProgress * 72;
    const flowRate = Number(flowInput.value);
    feedClip.setAttribute("y", feedTop.toFixed(2));
    feedClip.setAttribute("height", Math.max(0, 242 - feedTop).toFixed(2));
    feedLevel.setAttribute("d", `M49 ${feedTop.toFixed(2)}q22-7 49 0t49 0`);
    collectorClip.setAttribute("y", collectorTop.toFixed(2));
    collectorClip.setAttribute("height", Math.max(0, 233 - collectorTop).toFixed(2));
    transferRateReadout.textContent = `${flowRate.toFixed(2)} L/s`;
    transferFrom.textContent = isForward ? "TK–01" : "V–02";
    transferTo.textContent = isForward ? "V–02" : "TK–01";
    routeArrow.textContent = isForward ? "⟶" : "⟵";
    diagramArrow.setAttribute("d", isForward
      ? "M195 268h590m-12-7 12 7-12 7"
      : "M785 268H195m12-7-12 7 12 7");
    directionButton.setAttribute("aria-pressed", String(!isForward));
    directionButton.setAttribute("aria-label", `Switch flow direction to ${isForward ? "V–02" : "TK–01"} → ${isForward ? "TK–01" : "V–02"}`);
    directionButtonLabel.textContent = isForward ? "Reverse flow" : "Forward flow";

    const state = transfer.running
      ? (progress > 0 ? "Transferring" : "Line charged")
      : (transfer.complete ? "Transfer complete" : transfer.sourceEmpty ? "Source empty" : transfer.hasFlowed ? "Pump paused" : "Line charged");
    const buttonText = transfer.running
      ? "Pause pump"
      : (transfer.sourceEmpty ? "Source empty" : transfer.hasFlowed && !transfer.complete ? "Resume pump" : "Run transfer");
    transferHint.hidden = !transfer.sourceEmpty;
    document.querySelector("#line-state").textContent = state;
    pumpButtonLabel.textContent = buttonText;
    pumpButton.setAttribute("aria-label", buttonText);
    pumpButton.disabled = transfer.sourceEmpty;
    pumpButton.setAttribute("aria-pressed", String(transfer.running));
    pumpSymbol.setAttribute("aria-label", buttonText);
    pumpSymbol.setAttribute("aria-pressed", String(transfer.running));
    pumpSymbol.setAttribute("aria-disabled", String(transfer.sourceEmpty));
    pumpSymbol.setAttribute("tabindex", transfer.sourceEmpty ? "-1" : "0");
    pumpSymbol.classList.toggle("is-running", transfer.running);
    if (window.PipeAnimation) {
      window.PipeAnimation.setTransfer({ running: transfer.running, progress, flowRate, direction: transferDirection });
    }
  }

  function transferFrame(time) {
    if (!transfer.running) return;
    if (transfer.lastFrame) {
      const previousProgress = transfer.progress;
      if (reducedMotion) {
        transfer.progress = 1;
      } else {
        const elapsed = Math.min(100, time - transfer.lastFrame);
        transfer.progress = Math.min(1, transfer.progress + elapsed * Number(flowInput.value) / 15000);
      }
      if (transfer.progress > previousProgress) transfer.hasFlowed = true;
    }
    transfer.lastFrame = time;
    if (transfer.progress >= 1) {
      transfer.running = false;
      transfer.lastFrame = 0;
      transfer.complete = transfer.hasFlowed;
    }
    renderTransfer();
    if (transfer.running) requestAnimationFrame(transferFrame);
  }

  function togglePump() {
    if (transfer.sourceEmpty) return;
    if (transfer.running) {
      transfer.running = false;
      transfer.lastFrame = 0;
      renderTransfer();
      return;
    }
    if (transfer.progress >= 1 || transfer.sourceEmpty) {
      transfer.progress = 0;
      transfer.hasFlowed = false;
      transfer.complete = false;
      transfer.sourceEmpty = false;
    }
    transfer.running = true;
    transfer.lastFrame = 0;
    renderTransfer();
    requestAnimationFrame(transferFrame);
  }

  function update() {
    const flowRateLps = Number(flowInput.value);
    const diameterMm = Number(diameterInput.value);
    const lengthM = Number(lengthInput.value);
    const roughnessMm = Number(roughnessInput.value);
    const viscosity = viscosityFromPosition(viscosityInput.value);
    const result = PipePhysics.calculateFlow({ flowRateLps, diameterMm, density, viscosity, lengthM, roughnessMm });

    document.querySelector("#flow-value").textContent = `${flowRateLps.toFixed(2)} L/s`;
    document.querySelector("#diameter-value").textContent = `${diameterMm} mm`;
    document.querySelector("#pipe-length-output").textContent = `${lengthM} m`;
    document.querySelector("#footer-length").textContent = `${lengthM} m`;
    document.querySelector("#roughness-value").textContent = roughnessMm === 0 ? "0 mm · smooth" : `${roughnessMm.toFixed(2)} mm`;
    document.querySelector("#footer-roughness").textContent = roughnessMm === 0 ? "smooth pipe" : `${roughnessMm.toFixed(2)} mm roughness`;
    document.querySelector("#viscosity-value").textContent = `${formatViscosity(viscosity)} Pa·s`;
    document.querySelector("#temperature-value").textContent = `${selectedTemperatureC} °C`;
    document.querySelector("#velocity-result").textContent = result.velocity.toFixed(2);
    const reynoldsDisplay = Math.round(result.reynolds).toLocaleString();
    document.querySelector("#gauge-number").textContent = reynoldsDisplay;
    document.querySelector("#pressure-result").textContent = (result.pressureDropPa / 1000).toFixed(2);
    document.querySelector("#regime-result").textContent = result.regime;
    document.querySelector("#friction-note").textContent = result.frictionLabel;
    correlationNote.textContent = result.correlationNote;
    correlationNote.hidden = !result.correlationNote;

    const laminarEnd = gaugeFraction(2300) * 100;
    const transitionEnd = gaugeFraction(4000) * 100;
    const laminarZone = document.querySelector("#laminar-zone");
    const transitionZone = document.querySelector("#transition-zone");
    const turbulentZone = document.querySelector("#turbulent-zone");
    laminarZone.style.left = "0";
    laminarZone.style.width = `${laminarEnd}%`;
    transitionZone.style.left = `${laminarEnd}%`;
    transitionZone.style.width = `${transitionEnd - laminarEnd}%`;
    turbulentZone.style.left = `${transitionEnd}%`;
    turbulentZone.style.width = `${100 - transitionEnd}%`;
    document.querySelector("#threshold-2300").style.left = `${laminarEnd}%`;
    document.querySelector("#threshold-4000").style.left = `${transitionEnd}%`;
    positionGaugeTicks();
    document.querySelector("#gauge-needle").style.left = `${gaugeFraction(result.reynolds) * 100}%`;
    const regimeColors = { Laminar: "#006b77", Transitional: "#815500", Turbulent: "#a12f32" };
    const regimeColor = regimeColors[result.regime];
    document.documentElement.style.setProperty("--fluid", activeFluid.color);
    const colorChannels = activeFluid.color.match(/[a-f\d]{2}/gi).map((channel) => parseInt(channel, 16));
    document.documentElement.style.setProperty("--fluid-rgb", colorChannels.join(", "));
    document.querySelector("#regime-dot").style.setProperty("--fluid", regimeColor);
    document.querySelector("#regime-dot").style.backgroundColor = regimeColor;
    document.querySelector("#regime-dot").style.boxShadow = `0 0 9px ${regimeColor}`;
    document.querySelector("#density-short").textContent = density.toLocaleString();
    document.querySelector("#svg-diameter").textContent = `${diameterMm} mm`;
    document.querySelector("#fluid-caption").textContent = `${activeFluid.name} · ${activeFluid.composition}`;
    const challengeDelta = Math.abs(result.reynolds - 4000);
    const relation = result.reynolds < 4000 ? "below" : result.reynolds > 4000 ? "above" : "at";
    document.querySelector("#challenge-distance").innerHTML = `Current Re is <strong>${Math.round(result.reynolds).toLocaleString()}</strong>, ${Math.round(challengeDelta).toLocaleString()} ${relation} the Re 4,000 turbulence threshold.`;

    const note = document.querySelector("#density-note");
    note.textContent = `${densityPresetName} density: ${density.toLocaleString()} kg/m³`;
    document.querySelectorAll(".preset-button").forEach((button) => {
      const selected = button.dataset.preset === activePreset;
      button.classList.toggle("active", selected);
      button.setAttribute("aria-pressed", String(selected));
    });
    const warningKinds = renderLimitWarnings(result);
    announceFlowStatus(result.regime, warningKinds);
    renderCalculationDetails(result);
    if (window.PipeAnimation) window.PipeAnimation.setFlow(result, diameterMm);
    if (window.updatePressureChart) {
      window.updatePressureChart(flowRateLps, diameterMm, density, viscosity, lengthM, roughnessMm, result);
    }
    renderTransfer();
  }

  [flowInput, diameterInput, lengthInput, roughnessInput].forEach((input) => input.addEventListener("input", update));
  viscosityInput.addEventListener("input", () => {
    // Keep the selected preset density while releasing the preset viscosity selection.
    activePreset = "custom";
    if (activeFluidKey === "water") {
      temperatureNote.textContent = `Water density follows ${selectedTemperatureC} °C data; viscosity is manually adjusted. Move the temperature slider to restore sourced viscosity.`;
    }
    update();
  });
  temperatureInput.addEventListener("input", () => {
    selectedTemperatureC = Number(temperatureInput.value);
    if (activeFluidKey === "water") {
      applyTemperatureProperties();
      activePreset = activeFluidKey;
      updateTemperatureControl();
    }
    update();
  });
  document.querySelectorAll('input[type="range"]').forEach((input) => {
    input.addEventListener("input", hideChallengeAnswer);
  });

  document.querySelectorAll(".preset-button").forEach((button) => {
    button.addEventListener("click", () => {
      const preset = presets[button.dataset.preset];
      if (!preset) return;
      hideChallengeAnswer();
      density = preset.density;
      activePreset = button.dataset.preset;
      activeFluidKey = button.dataset.preset;
      densityPresetName = preset.name;
      activeFluid = preset;
      viscosityInput.value = String(positionFromViscosity(preset.viscosity));
      if (activeFluidKey === "water") applyTemperatureProperties();
      updateTemperatureControl();
      update();
    });
  });

  pumpButton.addEventListener("click", togglePump);
  pumpSymbol.addEventListener("click", togglePump);
  pumpSymbol.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      togglePump();
    }
  });
  directionButton.addEventListener("click", () => {
    const previousProgress = transfer.progress;
    transferDirection = transferDirection === "forward" ? "reverse" : "forward";
    transfer.progress = 1 - previousProgress;
    transfer.hasFlowed = previousProgress > 0 && previousProgress < 1;
    transfer.complete = false;
    transfer.sourceEmpty = previousProgress === 0;
    if (transfer.sourceEmpty) transfer.running = false;
    transfer.lastFrame = 0;
    renderTransfer();
  });
  document.querySelectorAll(".rate-step-button").forEach((button) => {
    button.addEventListener("click", () => {
      const nextRate = Math.max(0.01, Math.min(5, Number(flowInput.value) + Number(button.dataset.rateStep) * 0.1));
      flowInput.value = nextRate.toFixed(2);
      flowInput.dispatchEvent(new Event("input", { bubbles: true }));
    });
  });
  moreFluidsButton.addEventListener("click", () => {
    const expanded = moreFluidsButton.getAttribute("aria-expanded") !== "true";
    moreFluids.hidden = !expanded;
    moreFluidsButton.setAttribute("aria-expanded", String(expanded));
  });

  document.querySelector("#challenge-button").addEventListener("click", () => {
    // Give the experiment its strongest possible honey case within the available controls.
    const honey = presets.honey;
    density = honey.density;
    densityPresetName = honey.name;
    activeFluid = honey;
    activeFluidKey = "honey";
    activePreset = "honey";
    flowInput.value = flowInput.max;
    diameterInput.value = diameterInput.min;
    viscosityInput.value = String(positionFromViscosity(honey.viscosity));
    updateTemperatureControl();
    update();

    const maximum = PipePhysics.calculateFlow({
      flowRateLps: Number(flowInput.max),
      diameterMm: Number(diameterInput.min),
      density: honey.density,
      viscosity: honey.viscosity,
      lengthM: Number(lengthInput.value),
      roughnessMm: Number(roughnessInput.value)
    });
    const remaining = 4000 - maximum.reynolds;
    challengeAnswer.textContent = `Maximum honey setting: Q = 5.00 L/s, D = 10 mm, μ = 10 Pa·s, L = ${Number(lengthInput.value)} m, ε = ${Number(roughnessInput.value).toFixed(2)} mm. That reaches Re ${maximum.reynolds.toFixed(1)}—about ${remaining.toFixed(0)} below 4,000. Honey cannot become turbulent within these flow, diameter, length, and roughness limits; its high viscosity keeps Re low even at the highest flow and smallest pipe.`;
    challengeAnswer.hidden = false;
  });

  update();

  // Chart.js draws pressure drop over the full flow range and highlights the current setting.
  const chartCanvas = document.querySelector("#pressure-chart");
  const chartStatus = document.querySelector("#chart-status");
  let pressureChart = null;
  if (window.Chart) {
    pressureChart = new Chart(chartCanvas, {
      type: "line",
      data: { datasets: [
        { label: "Pressure drop", data: [], parsing: false, borderColor: "#72552a", backgroundColor: "rgba(176,141,87,.14)", borderWidth: 2, pointRadius: 0, tension: 0.18 },
        { label: "Current setting", data: [], parsing: false, showLine: false, pointRadius: 6, pointHoverRadius: 8, pointBackgroundColor: "#10242c", pointBorderColor: "#ffffff", pointBorderWidth: 2 }
      ] },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        plugins: { legend: { display: false }, tooltip: { callbacks: { label: (context) => `${context.parsed.y.toFixed(2)} kPa` } } },
        scales: {
          x: { type: "linear", min: 0, max: 5, title: { display: true, text: "Flow rate Q (L/s)", color: "#52666d" }, grid: { color: "rgba(16,36,44,.12)" }, ticks: { color: "#52666d" } },
          y: { beginAtZero: true, title: { display: true, text: "Pressure drop (kPa)", color: "#52666d" }, grid: { color: "rgba(16,36,44,.12)" }, ticks: { color: "#52666d" } }
        }
      }
    });
    chartStatus.textContent = "Current flow rate is marked with a dot.";
  } else {
    chartStatus.textContent = "Chart unavailable: Chart.js could not be loaded.";
  }

  window.updatePressureChart = function (flowRateLps, diameterMm, fluidDensity, viscosity, lengthM, roughnessMm, currentResult) {
    if (!pressureChart) return;
    const points = [];
    const sampleCount = 100;
    for (let index = 0; index <= sampleCount; index += 1) {
      const q = 0.01 + (5 - 0.01) * index / sampleCount;
      const sample = PipePhysics.calculateFlow({
        flowRateLps: q,
        diameterMm,
        density: fluidDensity,
        viscosity,
        lengthM,
        roughnessMm
      });
      points.push({ x: q, y: sample.pressureDropPa / 1000 });
    }
    pressureChart.data.datasets[0].data = points;
    pressureChart.data.datasets[1].data = [{ x: flowRateLps, y: currentResult.pressureDropPa / 1000 }];
    pressureChart.update("none");
  };
  update();
  requestAnimationFrame(transferFrame);
})();
