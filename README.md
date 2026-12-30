# Animalia 3D (2.5D Cel-Shaded Edition)

Optimized multi-file 2.5D/3D web & mobile platformer built with Three.js, custom 2.5D cel-shading & inverted-hull ink outline GLSL shaders, and parametric watertight Sculta `.glb` character models.

## Multi-File Architecture
- `index.html` — Clean semantic entry shell (9.8 KB)
- `css/styles.css` — Responsive desktop & mobile HUD styles
- `js/textures.js` — Procedural PBR canvas textures
- `js/shaders.js` — 2.5D cel-shading, inverted-hull ink outline, sky, cloud, and mountain GLSL shaders
- `js/rig.js` — 15+ joint hierarchical skeletal rig (`pelvis`, `chest`, `neck`, `head`, `earL/R`, `scarfL/R`, `shoulderL/R`, `elbowL/R`, `hipL/R`, `kneeL/R`, `tail`)
- `js/game.js` — Parallel binary `.glb` asset loader, 120 Hz fixed-timestep physics, shaped 4-pose overlapping animation, Web Audio SFX, and game loop
- `assets/models/*.glb` — 8 real binary `.glb` 3D models loaded in parallel
- `sculta/hamster.sculta` — Parametric Sculta source for the 40-part Meadow Hamster
