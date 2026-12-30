/* SI-unit pipe-flow calculations. Q and D are converted from L/s and mm; L is metres. */
(function (global) {
  "use strict";

  const DEFAULT_PIPE_LENGTH_M = 10;
  const DEFAULT_ROUGHNESS_MM = 0;

  function swameeJainFrictionFactor(reynolds, relativeRoughness) {
    const logTerm = Math.log10(relativeRoughness / 3.7 + 5.74 / Math.pow(reynolds, 0.9));
    return 0.25 / Math.pow(logTerm, 2);
  }

  function calculateFlow({
    flowRateLps,
    diameterMm,
    density,
    viscosity,
    lengthM = DEFAULT_PIPE_LENGTH_M,
    roughnessMm = DEFAULT_ROUGHNESS_MM
  }) {
    const Q = flowRateLps / 1000; // Convert litres/second to cubic metres/second.
    const D = diameterMm / 1000; // Convert millimetres to metres.
    const L = lengthM;
    const epsilon = roughnessMm / 1000; // Convert millimetres to metres.
    const v = (4 * Q) / (Math.PI * D ** 2); // Mean speed from Q = area × mean speed.
    const Re = (density * v * D) / viscosity; // Inertial forces divided by viscous forces.
    const relativeRoughness = epsilon / D;

    let regime;
    if (Re < 2300) regime = "Laminar";
    else if (Re <= 4000) regime = "Transitional";
    else regime = "Turbulent";

    let frictionFactor;
    let frictionLabel;
    let frictionEquation;
    let frictionSubstitution;
    let correlationNote = "";
    if (Re < 2300) {
      frictionFactor = 64 / Re; // Exact fully developed laminar pipe-flow relation.
      frictionLabel = "Laminar relation";
      frictionEquation = "f = 64 / Re";
      frictionSubstitution = `f = 64 / ${Re.toFixed(2)} = ${frictionFactor.toFixed(5)}`;
    } else if (Re <= 4000) {
      const fLaminar = 64 / Re;
      const fTurbulent = roughnessMm > 0
        ? swameeJainFrictionFactor(Re, relativeRoughness)
        : 0.316 / Math.pow(Re, 0.25);
      const blend = (Re - 2300) / (4000 - 2300);
      frictionFactor = fLaminar + blend * (fTurbulent - fLaminar); // Smooth estimate across transition.
      frictionLabel = roughnessMm > 0
        ? "Transitional blend with Swamee–Jain rough-pipe estimate"
        : "Transitional blend with Blasius smooth-pipe estimate";
      frictionEquation = roughnessMm > 0
        ? "f = (1 - β)(64 / Re) + β × 0.25 / [log10(ε / (3.7D) + 5.74 / Re^0.9)]²"
        : "Linear blend between f = 64 / Re and f = 0.316 / Re^0.25";
      frictionSubstitution = `β = ${blend.toFixed(4)}; f_lam = ${fLaminar.toFixed(5)}; f_turb = ${fTurbulent.toFixed(5)}; f = ${frictionFactor.toFixed(5)}`;
    } else if (Re > 4000 && (roughnessMm > 0 || Re > 100000)) {
      frictionFactor = swameeJainFrictionFactor(Re, relativeRoughness);
      frictionLabel = roughnessMm > 0 ? "Swamee–Jain (rough pipe)" : "Swamee–Jain (smooth pipe)";
      frictionEquation = "f = 0.25 / [log10(ε / (3.7D) + 5.74 / Re^0.9)]^2";
      frictionSubstitution = `ε / D = ${relativeRoughness.toPrecision(4)}; Re = ${Re.toFixed(2)}; f = ${frictionFactor.toFixed(5)}`;
    } else {
      frictionFactor = 0.316 / Math.pow(Re, 0.25); // Blasius smooth-pipe approximation.
      frictionLabel = "Blasius (smooth-pipe correlation)";
      frictionEquation = "f = 0.316 / Re^0.25";
      frictionSubstitution = `f = 0.316 / ${Re.toFixed(2)}^0.25 = ${frictionFactor.toFixed(5)}`;
    }

    const usesSwameeJain = (Re > 2300 && Re <= 4000 && roughnessMm > 0)
      || (Re > 4000 && (roughnessMm > 0 || Re > 100000));
    if (usesSwameeJain) {
      const rangeIssues = [];
      if (Re < 5000 || Re > 1e8) rangeIssues.push(`Re = ${Re.toFixed(0)} (typical range 5,000–1e8)`);
      if (relativeRoughness < 1e-6 || relativeRoughness > 1e-2) {
        rangeIssues.push(`ε/D = ${relativeRoughness.toPrecision(3)} (typical range 1e-6–1e-2)`);
      }
      if (rangeIssues.length) {
        correlationNote = `Swamee–Jain is outside its typical range: ${rangeIssues.join("; ")}. Result is still calculated.`;
      }
    }

    // Darcy–Weisbach: friction factor × length/diameter × dynamic pressure.
    const pressureDropPa = frictionFactor * (L / D) * (density * v ** 2 / 2);
    const calculationDetails = {
      velocity: {
        equation: "v = 4Q / (πD²)",
        substitution: `v = 4 × ${Q.toPrecision(5)} m³/s / [π × (${D.toPrecision(5)} m)²] = ${v.toFixed(4)} m/s`
      },
      reynolds: {
        equation: "Re = ρvD / μ",
        substitution: `Re = ${density.toFixed(2)} kg/m³ × ${v.toFixed(4)} m/s × ${D.toPrecision(5)} m / ${viscosity.toPrecision(5)} Pa·s = ${Re.toFixed(2)} (dimensionless)`
      },
      frictionFactor: {
        equation: frictionEquation,
        substitution: frictionSubstitution,
        method: frictionLabel
      },
      pressureDrop: {
        equation: "Δp = f (L / D) (ρv² / 2)",
        substitution: `Δp = ${frictionFactor.toFixed(5)} × (${L.toFixed(2)} m / ${D.toPrecision(5)} m) × [${density.toFixed(2)} kg/m³ × (${v.toFixed(4)} m/s)² / 2] = ${pressureDropPa.toFixed(2)} Pa (${(pressureDropPa / 1000).toFixed(3)} kPa)`
      }
    };
    return {
      flowRateM3s: Q,
      diameterM: D,
      lengthM: L,
      roughnessM: epsilon,
      relativeRoughness,
      velocity: v,
      reynolds: Re,
      regime,
      frictionFactor,
      frictionLabel,
      correlationNote,
      pressureDropPa,
      calculationDetails
    };
  }

  global.PipePhysics = { DEFAULT_PIPE_LENGTH_M, DEFAULT_ROUGHNESS_MM, calculateFlow };
})(window);
