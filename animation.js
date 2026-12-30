/* Canvas illustration of Reynolds' dye experiment; it does not solve the fluid field. */
(function (global) {
  "use strict";

  const canvas = document.querySelector("#pipe-canvas");
  const context = canvas.getContext("2d");
  const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  const motes = Array.from({ length: 92 }, (_, index) => ({
    x: (index * 0.61803398875) % 1,
    phase: index * 2.399963229728653,
    size: 0.7 + (index % 4) * 0.35
  }));
  let current = {
    velocity: 1,
    reynolds: 0,
    direction: "forward"
  };
  let width = 0;
  let height = 0;
  let pixelRatio = 1;
  let liquidTint = "#32d9ef";
  let motionTime = 0;
  let previousFrame = 0;
  let frameId = 0;
  let reducedMotion = motionQuery.matches;

  function smoothStep(start, end, value) {
    const position = Math.max(0, Math.min(1, (value - start) / (end - start)));
    return position * position * (3 - 2 * position);
  }

  function fractional(value) {
    return value - Math.floor(value);
  }

  function roundedRectPath(x, y, rectWidth, rectHeight, radius) {
    context.beginPath();
    context.moveTo(x + radius, y);
    context.lineTo(x + rectWidth - radius, y);
    context.quadraticCurveTo(x + rectWidth, y, x + rectWidth, y + radius);
    context.lineTo(x + rectWidth, y + rectHeight - radius);
    context.quadraticCurveTo(x + rectWidth, y + rectHeight, x + rectWidth - radius, y + rectHeight);
    context.lineTo(x + radius, y + rectHeight);
    context.quadraticCurveTo(x, y + rectHeight, x, y + rectHeight - radius);
    context.lineTo(x, y + radius);
    context.quadraticCurveTo(x, y, x + radius, y);
    context.closePath();
  }

  function readLiquidTint() {
    liquidTint = getComputedStyle(document.documentElement).getPropertyValue("--fluid").trim() || "#32d9ef";
  }

  function drawTube() {
    if (!width || !height) return;
    context.clearRect(0, 0, width, height);

    const tubeX = Math.min(18, width * 0.035);
    const tubeWidth = Math.max(0, width - tubeX * 2);
    const tubeHeight = Math.min(260, Math.max(160, height - 20));
    const tubeY = (height - tubeHeight) / 2;
    const radius = Math.min(tubeHeight / 2, tubeWidth / 2);
    const tubeLeft = tubeX + 5;
    const tubeRight = tubeX + tubeWidth - 5;
    const centerY = tubeY + tubeHeight / 2;
    const reynolds = Math.max(0, current.reynolds);
    const transition = smoothStep(2300, 4000, reynolds);
    const turbulence = smoothStep(4000, 18000, reynolds);
    const speedScale = Math.min(3, Math.max(0.15, Math.sqrt(current.velocity)));
    const time = motionTime * speedScale;
    const forward = current.direction !== "reverse";

    context.save();
    roundedRectPath(tubeX, tubeY, tubeWidth, tubeHeight, radius);
    context.clip();

    const baseGradient = context.createLinearGradient(0, tubeY, 0, tubeY + tubeHeight);
    baseGradient.addColorStop(0, "#0b2a34");
    baseGradient.addColorStop(0.48, "#08222b");
    baseGradient.addColorStop(1, "#0b2a34");
    context.fillStyle = baseGradient;
    context.fillRect(tubeX, tubeY, tubeWidth, tubeHeight);
    context.globalAlpha = 0.12;
    context.fillStyle = liquidTint;
    context.fillRect(tubeX, tubeY, tubeWidth, tubeHeight);
    context.globalAlpha = 1;

    context.beginPath();
    context.rect(tubeX, tubeY + tubeHeight * 0.1, tubeWidth, tubeHeight * 0.12);
    context.fillStyle = "rgb(203 233 237 / 5%)";
    context.fill();
    context.beginPath();
    context.rect(tubeX, tubeY + tubeHeight * 0.81, tubeWidth, tubeHeight * 0.08);
    context.fillStyle = "rgb(203 233 237 / 4%)";
    context.fill();

    drawFilament(tubeLeft, tubeRight, centerY, tubeHeight, transition, turbulence, time, forward);
    if (transition > 0) drawTransitionBursts(tubeLeft, tubeRight, centerY, tubeHeight, transition, time, forward);
    if (turbulence > 0) drawEddies(tubeLeft, tubeRight, centerY, tubeHeight, turbulence, time, forward);

    context.restore();

    roundedRectPath(tubeX, tubeY, tubeWidth, tubeHeight, radius);
    const glassGradient = context.createLinearGradient(0, tubeY, 0, tubeY + tubeHeight);
    glassGradient.addColorStop(0, "rgb(210 235 239 / 55%)");
    glassGradient.addColorStop(0.035, "rgb(210 235 239 / 13%)");
    glassGradient.addColorStop(0.5, "rgb(210 235 239 / 3%)");
    glassGradient.addColorStop(0.965, "rgb(210 235 239 / 12%)");
    glassGradient.addColorStop(1, "rgb(210 235 239 / 43%)");
    context.strokeStyle = glassGradient;
    context.lineWidth = 1.5;
    context.stroke();

    context.beginPath();
    context.moveTo(tubeX + radius, tubeY + 5);
    context.lineTo(tubeX + tubeWidth - radius, tubeY + 5);
    context.strokeStyle = "rgb(239 251 252 / 42%)";
    context.lineWidth = 1;
    context.stroke();

    const nozzleX = forward ? tubeX + 3 : tubeX + tubeWidth - 3;
    context.beginPath();
    context.arc(nozzleX, centerY, Math.max(4, tubeHeight * 0.035), 0, Math.PI * 2);
    context.fillStyle = "#b9d1d5";
    context.fill();
    context.beginPath();
    context.arc(nozzleX, centerY, Math.max(2, tubeHeight * 0.018), 0, Math.PI * 2);
    context.fillStyle = "#e0336f";
    context.fill();
  }

  function drawFilament(left, right, centerY, tubeHeight, transition, turbulence, time, forward) {
    const length = right - left;
    const steps = Math.max(90, Math.ceil(length / 4));
    const amplitude = tubeHeight * (transition * 0.105 + turbulence * 0.015);
    const phaseShift = forward ? 1 : -1;
    let activeSegment = false;

    context.beginPath();
    for (let index = 0; index <= steps; index += 1) {
      const progress = index / steps;
      const x = forward ? left + progress * length : right - progress * length;
      const wave = Math.sin(progress * 18 + time * 2.1 * phaseShift) * 0.64
        + Math.sin(progress * 41 - time * 1.3 * phaseShift) * 0.36;
      const turbulentMotion = (
        Math.sin(progress * 34 + time * 1.7 * phaseShift)
        * Math.cos(progress * 13 - time * 1.1)
      );
      const y = centerY + wave * amplitude + turbulentMotion * tubeHeight * 0.42 * turbulence;
      const gapValue = (
        Math.sin(progress * 143 + time * 2.8)
        * Math.sin(progress * 79 - time * 1.9)
        + 1
      ) / 2;
      const visible = gapValue > turbulence * 0.83;

      if (visible) {
        if (!activeSegment) context.moveTo(x, y);
        else context.lineTo(x, y);
        activeSegment = true;
      } else {
        activeSegment = false;
      }
    }

    context.strokeStyle = "#e0336f";
    context.globalAlpha = 0.96 - turbulence * 0.23;
    context.lineWidth = Math.max(2, tubeHeight * 0.018);
    context.lineCap = "round";
    context.lineJoin = "round";
    context.shadowColor = "rgb(224 51 111 / 68%)";
    context.shadowBlur = 7 + turbulence * 5;
    context.stroke();
    context.shadowBlur = 0;
    context.globalAlpha = 1;

    if (turbulence > 0.04) drawMotes(left, right, centerY, tubeHeight, turbulence, time, forward);
  }

  function drawMotes(left, right, centerY, tubeHeight, turbulence, time, forward) {
    const length = right - left;
    const direction = forward ? 1 : -1;
    context.fillStyle = "#e0336f";
    for (const mote of motes) {
      const progress = fractional(mote.x + direction * time * 0.025);
      const x = forward ? left + progress * length : right - progress * length;
      const spread = Math.sin(mote.phase + time * 1.35) * 0.25
        + Math.cos(mote.phase * 0.63 - time * 0.8) * 0.17;
      const y = centerY + spread * tubeHeight * turbulence;
      context.globalAlpha = turbulence * (0.22 + 0.42 * (0.5 + 0.5 * Math.sin(mote.phase + time)));
      context.beginPath();
      context.arc(x, y, mote.size * (0.7 + turbulence * 0.7), 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
  }

  function drawTransitionBursts(left, right, centerY, tubeHeight, transition, time, forward) {
    const length = right - left;
    for (let index = 0; index < 5; index += 1) {
      const pulse = fractional(time * 0.11 + index * 0.247);
      const strength = Math.max(0, 1 - pulse / 0.13) * transition;
      if (strength < 0.015) continue;

      const position = fractional(time * 0.065 + index * 0.213);
      const x = forward ? left + position * length : right - position * length;
      const direction = forward ? 1 : -1;
      const reach = 20 + tubeHeight * 0.2 * strength;
      context.beginPath();
      for (let step = 0; step <= 12; step += 1) {
        const offset = (step / 12 - 0.5) * reach;
        const y = centerY + Math.sin(step * 0.95 + time * 4 + index) * tubeHeight * 0.12 * strength;
        if (step === 0) context.moveTo(x + offset * direction, y);
        else context.lineTo(x + offset * direction, y);
      }
      context.strokeStyle = "#f36a91";
      context.globalAlpha = strength * 0.68;
      context.lineWidth = 1.5 + strength * 1.4;
      context.lineCap = "round";
      context.stroke();
    }
    context.globalAlpha = 1;
  }

  function drawEddies(left, right, centerY, tubeHeight, turbulence, time, forward) {
    const length = right - left;
    const direction = forward ? 1 : -1;
    for (let index = 0; index < 13; index += 1) {
      const phase = index * 0.38196601125;
      const progress = fractional(phase + time * 0.035 * direction);
      const x = forward ? left + progress * length : right - progress * length;
      const y = centerY + Math.sin(phase * 11 + time * 0.55) * tubeHeight * 0.32;
      const radius = tubeHeight * (0.018 + (index % 4) * 0.009) * turbulence;
      if (radius < 1) continue;

      context.beginPath();
      for (let step = 0; step <= 24; step += 1) {
        const angle = step / 24 * Math.PI * 3.2 + time * 1.2 + phase * 7;
        const localRadius = radius * (0.2 + step / 24 * 0.8);
        const pointX = x + Math.cos(angle) * localRadius;
        const pointY = y + Math.sin(angle) * localRadius;
        if (step === 0) context.moveTo(pointX, pointY);
        else context.lineTo(pointX, pointY);
      }
      context.strokeStyle = index % 2 === 0 ? "#e0336f" : "#f36a91";
      context.globalAlpha = turbulence * 0.47;
      context.lineWidth = 1 + turbulence * 1.2;
      context.stroke();
    }
    context.globalAlpha = 1;
  }

  function draw() {
    drawTube();
  }

  function scheduleFrame() {
    if (!reducedMotion && frameId === 0) {
      frameId = requestAnimationFrame(frame);
    }
  }

  function frame(timestamp) {
    frameId = 0;
    const elapsed = previousFrame === 0 ? 0 : Math.min(0.05, (timestamp - previousFrame) / 1000);
    previousFrame = timestamp;
    if (!reducedMotion) motionTime += elapsed;
    draw();
    scheduleFrame();
  }

  function resize() {
    const bounds = canvas.getBoundingClientRect();
    pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    width = bounds.width;
    height = bounds.height;
    canvas.width = Math.max(1, Math.round(width * pixelRatio));
    canvas.height = Math.max(1, Math.round(height * pixelRatio));
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    draw();
  }

  function setFlow(result) {
    current = {
      ...current,
      velocity: result.velocity,
      reynolds: result.reynolds
    };
    readLiquidTint();
    draw();
    scheduleFrame();
  }

  function setTransfer(transfer) {
    current = { ...current, direction: transfer.direction };
    draw();
    scheduleFrame();
  }

  function onMotionPreferenceChange(event) {
    reducedMotion = event.matches;
    previousFrame = 0;
    if (reducedMotion && frameId) {
      cancelAnimationFrame(frameId);
      frameId = 0;
    } else {
      scheduleFrame();
    }
    draw();
  }

  new ResizeObserver(resize).observe(canvas);
  if (typeof motionQuery.addEventListener === "function") {
    motionQuery.addEventListener("change", onMotionPreferenceChange);
  } else {
    motionQuery.addListener(onMotionPreferenceChange);
  }
  readLiquidTint();
  resize();
  scheduleFrame();
  global.PipeAnimation = { setFlow, setTransfer };
})(window);
