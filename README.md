# Process Lab

Process Lab is an interactive pipe-flow simulator built with plain HTML, CSS, and JavaScript. It uses a Reynolds dye-experiment visualization to show laminar, transitional, and turbulent flow while users adjust flow rate, pipe diameter, fluid, viscosity, temperature, length, and roughness.

## Features

- Live Reynolds number and flow-regime results
- Animated dye-filament visualization with reduced-motion support
- Logarithmic Reynolds scale with laminar, transitional, and turbulent zones
- Fluid presets and optional additional liquids
- Adjustable flow rate, diameter, length, roughness, temperature, and viscosity
- Vessel-to-vessel transfer animation with reverse flow
- Pressure-drop warnings and calculation details
- Responsive desktop and mobile layouts
- Pressure-drop chart using Chart.js

## Run locally

Open `index.html` in a modern browser, or serve the project from any static-file server:

```bash
python -m http.server 8000
```

Then visit `http://localhost:8000`.

## Project files

- `index.html` - page structure and controls
- `styles.css` - visual design and responsive layouts
- `app.js` - interface state, controls, transfer animation, and chart updates
- `animation.js` - Reynolds dye-experiment canvas animation
- `physics.js` - pipe-flow and pressure-drop calculations

## Physics notes

The simulator uses the Darcy-Weisbach equation. Friction factors are calculated with laminar pipe-flow theory, Blasius or Swamee-Jain correlations as appropriate, and a transitional blend from Reynolds 2300 to 4000.

The dye visualization is illustrative and does not solve the Navier-Stokes equations or predict a computational fluid-dynamics field.

## Data and sources

Water properties use cited 10-40 C density and viscosity samples. Honey and several fluid presets use fixed illustrative preset values because reliable temperature-dependent data is not available for every fluid in the interface.
