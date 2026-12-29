# Animalia 3D — Sculta + Three.js Remake

A 3D web and mobile-friendly remake of [Animalia](https://github.com/nicojano200-stack/Animalia), featuring 7 watertight 3D models sculpted in **Sculta** (`sculta-3d` WASM), procedural FBM/Voronoi noise PBR textures & bump maps, atmospheric depth lighting, and a responsive liquid-glass HUD.

**Live Demo:** [https://animalia-3d.vercel.app](https://animalia-3d.vercel.app)

## Highlights
- **7 Watertight Sculta Models (`sculta/*.sculta`):** Meadow Hamster, Meadow Bunny, Tuxedo Cat, Red Fox, Golden Acorn, Hamster Burrow, and Purple Trampoline — embedded as binary glTF 2.0 (`.glb`) directly inside `index.html` with articulated limb, ear, and tail animations.
- **Procedural Noise PBR & Bump Maps:** Real-time 2D FBM & Voronoi noise textures and bump maps for clover grass, layered soil & pebbles, oak wood planks, frosted Voronoi ice, marbled chocolate, masonry stone walls, and plush character fur micro-bump.
- **Atmospheric Depth Lighting:** Exponential depth fog (`THREE.FogExp2`), animated FBM sky dome with solar disc and drifting clouds, additive volumetric sunbeam god-rays, drifting meadow pollen motes, and warm point lights on the Golden Acorn and Hamster Burrow.
- **Web & Mobile Friendly:** Responsive safe-area HUD (`env(safe-area-inset-*)`), collapsible Quest drawer, ergonomic multi-touch controls (`touch-action: none`), portrait-adaptive camera framing, and 1-finger orbit + 2-finger pinch-to-zoom in the 3D Sculta Studio.
- **All 5 Playable Levels + Shaman Mode:** `tutorial-01` through `tutorial-04` and `home` sandbox, with variable jump height, coyote time, jump buffering, roll dash, vine swing, and live 3D prop summoning.

## Running Locally
Open `index.html` in any modern desktop or mobile browser (no build step required).
