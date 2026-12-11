# 3Dgesture_particle_driven
# AetherFlow — 3D Hand-Tracked Particle Studio

A real-time interactive 3D particle system built with **Three.js** and **MediaPipe Hands**. Morph up to 24,000 GPU-accelerated glowing particles across seven procedural 3D shapes, shift color palettes, and control expansion or orbit using live webcam hand gestures—or explore seamlessly with mouse, touch, and keyboard controls.

## Features

- **7 Procedural 3D Particle Templates:** Heart, Lotus Flower, Saturn (with tilted multi-band rings), Fireworks, Spiral Galaxy, DNA Helix, and Torus Knot.
- **Real-Time Webcam Hand Tracking:** Powered by MediaPipe Hands running 100% locally in the browser, with a collapsible Picture-in-Picture skeleton overlay.
- **Custom GLSL Shaders:** Soft radial-glow particles with additive blending, harmonic turbulence, size attenuation, and smooth color interpolation.
- **6 Curated Color Palettes + Custom Tint:** Rose Nebula, Solar Flare, Aurora Mint, Cyber Neon, Golden Saturn, Prism Bloom, plus live dual color pickers.
- **Interactive Controls & Clean View:** Live sliders for expansion, particle size, turbulence, auto-orbit speed, and particle count (6,000–24,000), plus a HUD toggle for full-screen visuals.

## Hand Gesture Controls

| Gesture | Action |
| :--- | :--- |
| **Open Palm / Pinch** | Dynamically expands or contracts the particle cloud |
| **Closed Fist** | Triggers a tight gravity implosion with vortex swirl |
| **Peace Sign (2 Fingers)** | Hold briefly (~0.6s) to morph to the next 3D shape |
| **Three Fingers Up** | Hold briefly (~0.6s) to cycle to the next color palette |
| **Hand Position (X / Y)** | Smoothly orbits and tilts the 3D sculpture |
| **Two Hands Apart / Together** | Scales the particle cloud continuously like a hologram |

## Keyboard & Mouse Controls

- **Drag:** Orbit the 3D scene
- **Scroll:** Zoom in and out
- **`1` – `7`:** Switch between particle templates
- **`C`:** Cycle color palettes
- **`Space`:** Trigger an Energy Burst pulse
- **`H`:** Hide or restore the UI overlay

## Project Structure

```text
├── index.html   # Layout, UI controls, and CDN imports
├── style.css    # Glassmorphic styling, sliders, and animations
└── app.js       # Three.js shader engine, 3D templates, and MediaPipe hand tracking
