function createAnimalFurMaterial(baseColor, opts = {}) {
  const sssAmt = opts.sss !== undefined ? opts.sss : 0.42;
  const furScale = opts.furScale !== undefined ? opts.furScale : 26.0;
  const roughness = opts.roughness !== undefined ? opts.roughness : 0.78;
  const isWood = !!opts.isWood;
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uBaseColor: { value: baseColor.clone() },
      uSunDir: charShaderUniforms.uSunDir,
      uSunColor: charShaderUniforms.uSunColor,
      uSkyColor: charShaderUniforms.uSkyColor,
      uGroundColor: charShaderUniforms.uGroundColor,
      uRimStrength: charShaderUniforms.uRimStrength,
      uFurDetail: charShaderUniforms.uFurDetail,
      uSSS: { value: sssAmt },
      uFurScale: { value: furScale },
      uRoughness: { value: roughness },
      uIsWood: { value: isWood ? 1.0 : 0.0 }
    },
    vertexShader: `
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec3 vLocalPos;
      void main() {
        vLocalPos = position;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uBaseColor;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uSkyColor;
      uniform vec3 uGroundColor;
      uniform float uRimStrength;
      uniform float uFurDetail;
      uniform float uSSS;
      uniform float uFurScale;
      uniform float uRoughness;
      uniform float uIsWood;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec3 vLocalPos;

      float hash3(vec3 p) {
        p = fract(p * vec3(0.1031, 0.1030, 0.0973));
        p += dot(p, p.yxz + 33.33);
        return fract((p.x + p.y) * p.z);
      }
      float noise3(vec3 p) {
        vec3 i = floor(p);
        vec3 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x),
              mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
          mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x),
              mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y),
          f.z
        );
      }
      float furFbm(vec3 p) {
        float v = 0.0;
        float a = 0.55;
        for (int i = 0; i < 3; i++) {
          v += a * noise3(p);
          p = p * 2.15 + vec3(1.7, 3.1, 2.3);
          a *= 0.45;
        }
        return v;
      }

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunDir);

        // Pixar-style silky fine directional fur micro-fibers (clean, luminous, zero muddy blotches!)
        vec3 sampleP = uIsWood > 0.5
          ? vLocalPos * vec3(uFurScale * 0.45, uFurScale * 1.45, uFurScale * 0.45)
          : vLocalPos * vec3(uFurScale * 2.15, uFurScale * 0.68, uFurScale * 2.15);

        float strand = furFbm(sampleP);
        float fineStrand = noise3(sampleP * 2.8);
        float furVal = strand * 0.55 + fineStrand * 0.45;

        // Gentle analytical 3D fur normal perturbation for silky combed sheen
        float eps = 0.025;
        float gx = furFbm(sampleP + vec3(eps, 0.0, 0.0)) - strand;
        float gy = furFbm(sampleP + vec3(0.0, eps, 0.0)) - strand;
        float gz = furFbm(sampleP + vec3(0.0, 0.0, eps)) - strand;
        vec3 pertN = normalize(N - vec3(gx, gy, gz) * (0.52 * uFurDetail));

        // Clean, luminous stylized-realistic fur palette (subtle golden-cream sheen, never muddy!)
        vec3 rootTint = uBaseColor * vec3(0.91, 0.88, 0.85);
        vec3 tipTint = min(vec3(1.0), uBaseColor * vec3(1.09, 1.07, 1.03) + vec3(0.025, 0.020, 0.012));
        vec3 albedo = mix(rootTint, tipTint, smoothstep(0.28, 0.78, furVal));

        // Soft stylized hemispherical AO (clean rounded volume without dark blotches)
        float ao = mix(0.86, 1.03, clamp(N.y * 0.5 + 0.5, 0.0, 1.0));

        // Warm Pixar subsurface-scattering wrap diffuse lighting
        float rawNdl = dot(pertN, L);
        float ndl = max(rawNdl, 0.0);
        float wrapDiff = max((rawNdl + uSSS) / (1.0 + uSSS), 0.0);
        float terminator = smoothstep(-0.32, 0.28, rawNdl) * (1.0 - smoothstep(0.18, 0.68, rawNdl));
        vec3 sssGlow = uBaseColor * vec3(1.22, 0.82, 0.56) * terminator * uSSS * 0.36;

        // Luminous sky + warm meadow bounce fill
        vec3 hemi = mix(uGroundColor * 0.76, uSkyColor * 0.94, pertN.y * 0.5 + 0.5);

        // Silky anisotropic fur/satin highlight
        vec3 H = normalize(L + V);
        float ndh = max(dot(pertN, H), 0.0);
        float specPow = mix(56.0, 16.0, uRoughness);
        float spec = pow(ndh, specPow) * (uIsWood > 0.5 ? 0.30 : 0.14) * (0.75 + furVal * 0.35);

        // Luminous golden backlit peach-fuzz rim halo
        float ndv = max(dot(N, V), 0.0);
        float fresnel = pow(1.0 - ndv, 2.45);
        float backSun = pow(max(dot(V, -L), 0.0), 2.2) * 0.6 + 0.4;
        vec3 rimCol = mix(uSkyColor * 0.92, uSunColor * 1.18, clamp(ndl * 0.6 + backSun * 0.5, 0.0, 1.0));
        vec3 velvetRim = rimCol * fresnel * (0.34 + uRimStrength * 0.44);

        vec3 col = albedo * (hemi * 0.64 + uSunColor * wrapDiff * 0.78) * ao
                 + sssGlow
                 + uSunColor * spec
                 + velvetRim;

        gl_FragColor = vec4(col, 1.0);
      }
    `
  });
  mat.userData.isCustomFur = true;
  return mat;
}

// Fluffy 3D Fur Shell Layer (gives the hamster/animal a real fuzzy silhouette around head, body, cheeks & tail!)
function createFurShellMaterial(baseColor) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    uniforms: {
      uBaseColor: { value: baseColor.clone() },
      uSunDir: charShaderUniforms.uSunDir,
      uSunColor: charShaderUniforms.uSunColor,
      uSkyColor: charShaderUniforms.uSkyColor,
      uShellOffset: { value: 0.011 }
    },
    vertexShader: `
      uniform float uShellOffset;
      varying vec3 vLocalPos;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      void main() {
        vLocalPos = position;
        vec3 displaced = position + normalize(normal) * uShellOffset;
        vec4 wp = modelMatrix * vec4(displaced, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uBaseColor;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uSkyColor;
      varying vec3 vLocalPos;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

      float hash3(vec3 p) {
        p = fract(p * vec3(0.1031, 0.1030, 0.0973));
        p += dot(p, p.yxz + 33.33);
        return fract((p.x + p.y) * p.z);
      }
      float noise3(vec3 p) {
        vec3 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x),
              mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
          mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x),
              mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y),
          f.z
        );
      }
      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunDir);
        float ndv = max(dot(N, V), 0.0);
        // Only show fluffy fiber tips near grazing silhouette + fine micro-tufts across surface
        float fuzz = noise3(vLocalPos * vec3(88.0, 44.0, 88.0));
        float tipMask = smoothstep(0.50, 0.88, fuzz);
        float rimFade = smoothstep(0.68, 0.14, ndv);
        float alpha = tipMask * rimFade * 0.52;
        if (alpha < 0.06) discard;
        float ndl = max(dot(N, L), 0.0);
        vec3 col = mix(uBaseColor * 1.02, min(vec3(1.0), uBaseColor * 1.18 + uSunColor * 0.24), ndl * 0.65 + rimFade * 0.4);
        col = mix(col, uSkyColor * 0.95, (1.0 - ndl) * rimFade * 0.28);
        gl_FragColor = vec4(col, alpha);
      }
    `
  });
}

// Photorealistic Living Wet-Cornea Eye Shader (crisp sun catchlight + sky crescent + deep iris depth)
function createWetEyeMaterial(baseColor) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uBaseColor: { value: baseColor.clone() },
      uSunDir: charShaderUniforms.uSunDir,
      uSunColor: charShaderUniforms.uSunColor,
      uSkyColor: charShaderUniforms.uSkyColor
    },
    vertexShader: `
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uBaseColor;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uSkyColor;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunDir);
        vec3 H = normalize(L + V);
        // Expressive Pixar living eye: deep glossy pupil + warm chestnut-amber iris ring + dual sparkle catchlights!
        float ndv = max(dot(N, V), 0.0);
        float irisRing = smoothstep(0.32, 0.72, 1.0 - ndv) * smoothstep(0.95, 0.62, 1.0 - ndv);
        float lowerWarm = smoothstep(0.15, -0.55, N.y);
        vec3 iris = uBaseColor * 0.45 + vec3(0.34, 0.17, 0.06) * (irisRing * 0.75 + lowerWarm * 0.45);
        // Primary bright Pixar sun catchlight + secondary offset sparkle dot
        float catchlight1 = pow(max(dot(N, H), 0.0), 150.0) * 2.1;
        vec3 H2 = normalize(normalize(vec3(-0.55, 0.35, 0.75)) + V);
        float catchlight2 = pow(max(dot(N, H2), 0.0), 180.0) * 0.95;
        float softSpec = pow(max(dot(N, H), 0.0), 24.0) * 0.24;
        float fresnel = pow(1.0 - ndv, 3.0);
        vec3 skyRefl = uSkyColor * fresnel * 0.55;
        vec3 col = iris + uSunColor * (catchlight1 + softSpec) + vec3(0.96, 0.98, 1.0) * catchlight2 + skyRefl;
        gl_FragColor = vec4(col, 1.0);
      }
    `
  });
}


// 2.5D Illustrated Cel-Shading Shader (looks like hand-drawn 2D animation in 3D space!)
function createToon25DMaterial(baseColor, opts = {}) {
  const col = (baseColor && baseColor.isColor) ? baseColor.clone() : new THREE.Color(baseColor || '#e2a663');
  const shadowTint = opts.shadowTint ? new THREE.Color(opts.shadowTint) : new THREE.Color('#6b3f2e');
  const rimStr = opts.rim !== undefined ? opts.rim : 0.34;
  const specStr = opts.spec !== undefined ? opts.spec : 0.14;
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: col },
      uShadowTint: { value: shadowTint },
      uSunDir: { value: new THREE.Vector3(0.48, 0.78, 0.40).normalize() },
      uRimStrength: { value: rimStr },
      uSpecStrength: { value: specStr }
    },
    vertexShader: `
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform vec3 uShadowTint;
      uniform vec3 uSunDir;
      uniform float uRimStrength;
      uniform float uSpecStrength;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunDir);

        float ndl = dot(N, L);
        // Crisp 3-band 2.5D cel ramp (hand-drawn animated look: clean sunlit highlight, vibrant midtone, warm shadow)
        float band1 = smoothstep(-0.18, -0.06, ndl);
        float band2 = smoothstep(0.46, 0.56, ndl);

        vec3 shadowCol = mix(uColor * 0.64, uColor * uShadowTint * 1.18, 0.45);
        vec3 midCol = uColor * 1.04;
        vec3 hiCol = mix(uColor * 1.16, vec3(1.0, 0.98, 0.92), 0.18);

        vec3 finalCol = mix(shadowCol, midCol, band1);
        finalCol = mix(finalCol, hiCol, band2);

        // Crisp 2D-style cel rim light along sunlit silhouette edge
        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.8);
        float rimMask = smoothstep(0.42, 0.58, fresnel) * smoothstep(-0.2, 0.35, ndl);
        finalCol += vec3(1.0, 0.96, 0.84) * rimMask * uRimStrength;

        // Optional crisp specular dot (for glossy nose / scarf accents)
        vec3 H = normalize(L + V);
        float spec = smoothstep(0.92, 0.96, max(dot(N, H), 0.0));
        finalCol += vec3(1.0, 0.99, 0.96) * spec * uSpecStrength;

        // Gentle warm ambient bounce from meadow grass below
        float upBounce = max(0.0, -N.y) * 0.08;
        finalCol += vec3(0.45, 0.62, 0.36) * upBounce;

        gl_FragColor = vec4(clamp(finalCol, 0.0, 1.0), 1.0);
      }
    `
  });
}

// Crisp 2.5D Inverted-Hull Ink Outline Shader (BackSide normal extrusion in warm espresso ink!)
function createInkOutlineMaterial(thickness = 0.0085, inkHex = '#2a1810') {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: {
      uThickness: { value: thickness },
      uInkColor: { value: new THREE.Color(inkHex) }
    },
    vertexShader: `
      uniform float uThickness;
      void main() {
        vec3 extruded = position + normalize(normal) * uThickness;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(extruded, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uInkColor;
      void main() {
        gl_FragColor = vec4(uInkColor, 1.0);
      }
    `
  });
}
