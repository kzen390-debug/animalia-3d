// =========================================================================
// 5B. REUSABLE 15-JOINT ARTICULATED SKELETON & HIGH-CRAFT CHARACTER POLISH
// =========================================================================
const RIG_SHARED = {
  goldMat: new THREE.MeshStandardMaterial({ color: '#fbbf24', emissive: '#b45309', emissiveIntensity: 0.25, roughness: 0.25, metalness: 0.85 }),
  crimsonMat: new THREE.MeshStandardMaterial({ color: '#dc2626', emissive: '#7f1d1d', emissiveIntensity: 0.14, roughness: 0.48, metalness: 0.08 }),
  emeraldMat: new THREE.MeshStandardMaterial({ color: '#10b981', emissive: '#065f46', emissiveIntensity: 0.18, roughness: 0.42, metalness: 0.12 }),
  glossWhiteMat: new THREE.MeshBasicMaterial({ color: '#ffffff' }),
  medallionGeo: new THREE.CylinderGeometry(0.055, 0.055, 0.022, 12),
  headbandGeo: new THREE.TorusGeometry(0.235, 0.028, 8, 20),
  ribbonGeo: new THREE.BoxGeometry(0.048, 0.018, 0.24),
  catchlightGeo: new THREE.SphereGeometry(0.014, 8, 8)
};

function rigCharacterSkeleton(rigRoot, hero) {
  const parts = {};
  hero.traverse((c) => {
    if (c.isMesh && c.name && !c.name.endsWith('_furshell')) {
      c.userData.basePos = c.position.clone();
      c.userData.baseRot = c.rotation.clone();
      c.userData.baseScale = c.scale.clone();
      parts[c.name] = c;
    }
  });

  rigRoot.updateMatrixWorld(true);
  const boxInParent = (parentGroup, mesh) => {
    parentGroup.updateMatrixWorld(true);
    const invP = new THREE.Matrix4().copy(parentGroup.matrixWorld).invert();
    return new THREE.Box3().setFromObject(mesh).applyMatrix4(invP);
  };
  const makeJoint = (parentGroup, posLocal, partNames) => {
    const existing = partNames.map(n => parts[n]).filter(Boolean);
    if (!existing.length) return null;
    const pivot = new THREE.Group();
    pivot.position.copy(posLocal);
    parentGroup.add(pivot);
    pivot.updateMatrixWorld(true);
    for (const m of existing) pivot.attach(m);
    return pivot;
  };

  const joints = {};

  // Joint 1: Pelvis
  const pelvisRef = parts.lower_torso || parts.body;
  if (pelvisRef) {
    const pb = boxInParent(hero, pelvisRef);
    const pPos = new THREE.Vector3(
      (pb.min.x + pb.max.x) * 0.5,
      pb.min.y + (pb.max.y - pb.min.y) * 0.50,
      (pb.min.z + pb.max.z) * 0.5
    );
    joints.pelvis = makeJoint(hero, pPos, parts.lower_torso ? ['lower_torso', 'lower_belly'] : ['body', 'belly']);
    if (joints.pelvis) joints.pelvis.userData.baseY = joints.pelvis.position.y;
  }
  const pelvisParent = joints.pelvis || hero;

  // Joint 2: Chest
  if (parts.upper_torso) {
    const cb = boxInParent(pelvisParent, parts.upper_torso);
    const cPos = new THREE.Vector3(
      (cb.min.x + cb.max.x) * 0.5,
      cb.min.y + (cb.max.y - cb.min.y) * 0.22,
      (cb.min.z + cb.max.z) * 0.5
    );
    joints.chest = makeJoint(pelvisParent, cPos, ['upper_torso', 'upper_belly']);
  }
  const chestParent = joints.chest || pelvisParent;

  // Joint 3: Neck / Collar + Flowing Scarf Tails
  if (parts.neck) {
    const nb = boxInParent(chestParent, parts.neck);
    const nPos = new THREE.Vector3(
      (nb.min.x + nb.max.x) * 0.5,
      nb.min.y + (nb.max.y - nb.min.y) * 0.35,
      (nb.min.z + nb.max.z) * 0.5
    );
    joints.neck = makeJoint(chestParent, nPos, ['neck', 'scarf_knot']);
    if (joints.neck) {
      const makeScarfTail = (tName) => {
        if (!parts[tName]) return null;
        const sb = boxInParent(joints.neck, parts[tName]);
        const sp = new THREE.Vector3((sb.min.x + sb.max.x) * 0.5, sb.max.y - 0.01, sb.max.z - 0.01);
        return makeJoint(joints.neck, sp, [tName]);
      };
      joints.scarfL = makeScarfTail('scarf_tail_l');
      joints.scarfR = makeScarfTail('scarf_tail_r');
    }
  }
  const neckParent = joints.neck || chestParent;

  // Joint 4: Head + Ears + Eyes
  if (parts.head) {
    const hb = boxInParent(neckParent, parts.head);
    const hPos = new THREE.Vector3(
      (hb.min.x + hb.max.x) * 0.5,
      hb.min.y + (hb.max.y - hb.min.y) * 0.16,
      (hb.min.z + hb.max.z) * 0.5
    );
    joints.head = makeJoint(neckParent, hPos, ['head', 'hair_tuft', 'cheek_l', 'cheek_r', 'blush_l', 'blush_r', 'muzzle', 'chin', 'snout', 'nose', 'sclera_l', 'sclera_r', 'iris_l', 'iris_r', 'eye_l', 'eye_r', 'sparkle_l', 'sparkle_r', 'brow_l', 'brow_r']);
    if (joints.head) {
      const earPivot = (outerName, innerName) => {
        const om = parts[outerName];
        if (!om) return null;
        const eb = boxInParent(joints.head, om);
        const ep = new THREE.Vector3((eb.min.x + eb.max.x) * 0.5, eb.min.y + 0.02, (eb.min.z + eb.max.z) * 0.5);
        return makeJoint(joints.head, ep, [outerName, innerName]);
      };
      joints.earL = earPivot('ear_l', 'ear_in_l');
      joints.earR = earPivot('ear_r', 'ear_in_r');
      const eyePivot = (side) => {
        const ref = parts['sclera_' + side] || parts['eye_' + side];
        if (!ref) return null;
        const eb = boxInParent(joints.head, ref);
        const ep = new THREE.Vector3((eb.min.x + eb.max.x) * 0.5, (eb.min.y + eb.max.y) * 0.5, (eb.min.z + eb.max.z) * 0.5);
        return makeJoint(joints.head, ep, ['sclera_' + side, 'iris_' + side, 'eye_' + side, 'sparkle_' + side]);
      };
      joints.eyeL = eyePivot('l');
      joints.eyeR = eyePivot('r');
    }
  }

  // Helper for 2-Bone Articulated Limb Chain
  const makeTwoBoneLimb = (parentGroup, upperName, lowerName, tipName, upperYFrac, lowerYFrac) => {
    const uMesh = parts[upperName];
    const lMesh = parts[lowerName];
    const tMesh = parts[tipName];
    if (!uMesh && !lMesh && !tMesh) return { upper: null, lower: null };
    const uRef = uMesh || lMesh || tMesh;
    const ub = boxInParent(parentGroup, uRef);
    const uPos = new THREE.Vector3(
      (ub.min.x + ub.max.x) * 0.5,
      ub.min.y + (ub.max.y - ub.min.y) * upperYFrac,
      (ub.min.z + ub.max.z) * 0.5
    );
    if (uMesh && lMesh) {
      const upper = makeJoint(parentGroup, uPos, [upperName]);
      const lb = boxInParent(upper, lMesh);
      const lPos = new THREE.Vector3(
        (lb.min.x + lb.max.x) * 0.5,
        lb.min.y + (lb.max.y - lb.min.y) * lowerYFrac,
        (lb.min.z + lb.max.z) * 0.5
      );
      const lower = makeJoint(upper, lPos, [lowerName, tipName]);
      return { upper, lower };
    }
    const upper = makeJoint(parentGroup, uPos, [upperName, lowerName, tipName]);
    return { upper, lower: null };
  };

  // Arms
  const armChainL = makeTwoBoneLimb(chestParent, parts.upper_arm_l ? 'upper_arm_l' : 'arm_l', 'forearm_l', 'paw_l', 0.82, 0.82);
  joints.shoulderL = armChainL.upper;
  joints.elbowL = armChainL.lower;
  const armChainR = makeTwoBoneLimb(chestParent, parts.upper_arm_r ? 'upper_arm_r' : 'arm_r', 'forearm_r', 'paw_r', 0.82, 0.82);
  joints.shoulderR = armChainR.upper;
  joints.elbowR = armChainR.lower;

  // Legs
  const legChainL = makeTwoBoneLimb(pelvisParent, parts.thigh_l ? 'thigh_l' : 'leg_l', 'shin_l', 'foot_l', 0.82, 0.84);
  joints.hipL = legChainL.upper;
  joints.kneeL = legChainL.lower;
  const legChainR = makeTwoBoneLimb(pelvisParent, parts.thigh_r ? 'thigh_r' : 'leg_r', 'shin_r', 'foot_r', 0.82, 0.84);
  joints.hipR = legChainR.upper;
  joints.kneeR = legChainR.lower;

  // Tail
  const tailRef = parts.tail_base || parts.tail;
  if (tailRef) {
    const tb = boxInParent(pelvisParent, tailRef);
    const tp = new THREE.Vector3((tb.min.x + tb.max.x) * 0.5, (tb.min.y + tb.max.y) * 0.5, tb.min.z + 0.02);
    joints.tail = makeJoint(pelvisParent, tp, ['tail_base', 'tail', 'tail_tip']);
  }

  return { parts, joints };
}

function attachCharacterPolish(joints, parts, isRival) {
  // Subtle glossy eye specular catchlights for lively expression on all animal models
  for (const side of ['L', 'R']) {
    const ej = joints['eye' + side];
    if (ej) {
      const cl = new THREE.Mesh(RIG_SHARED.catchlightGeo, RIG_SHARED.glossWhiteMat);
      cl.userData.shared = true;
      cl.position.set(side === 'L' ? 0.018 : -0.018, 0.024, 0.048);
      ej.add(cl);
      // v64: Secondary micro lower-opposite eye catchlight for expressive dual sparkle
      const cl2 = new THREE.Mesh(RIG_SHARED.catchlightGeo, RIG_SHARED.glossWhiteMat);
      cl2.userData.shared = true;
      cl2.scale.setScalar(0.45);
      cl2.position.set(side === 'L' ? -0.014 : 0.014, -0.016, 0.046);
      ej.add(cl2);
    }
  }

  // Sculpted racer collar medallion + flowing aerodynamic racing ribbons
  const collarParent = joints.neck || joints.chest || joints.pelvis;
  if (collarParent) {
    const medal = new THREE.Mesh(RIG_SHARED.medallionGeo, RIG_SHARED.goldMat);
    medal.userData.shared = true;
    medal.rotation.x = Math.PI * 0.5;
    medal.position.set(0, -0.02, 0.19);
    collarParent.add(medal);
  }

  if (isRival && joints.head) {
    // Sleek crimson-gold racing headband + twin animated trailing ribbons for AI Rival
    const band = new THREE.Mesh(RIG_SHARED.headbandGeo, RIG_SHARED.crimsonMat);
    band.userData.shared = true;
    band.rotation.x = Math.PI * 0.5 + 0.16;
    band.position.set(0, 0.30, 0.02);
    joints.head.add(band);

    const ribL = new THREE.Group();
    ribL.position.set(-0.07, 0.29, -0.21);
    const ribLMesh = new THREE.Mesh(RIG_SHARED.ribbonGeo, RIG_SHARED.crimsonMat);
    ribLMesh.userData.shared = true;
    ribLMesh.position.set(0, 0, -0.11);
    ribL.add(ribLMesh);
    joints.head.add(ribL);
    joints.rivalRibbonL = ribL;

    const ribR = new THREE.Group();
    ribR.position.set(0.07, 0.29, -0.21);
    const ribRMesh = new THREE.Mesh(RIG_SHARED.ribbonGeo, RIG_SHARED.goldMat);
    ribRMesh.userData.shared = true;
    ribRMesh.position.set(0, 0, -0.11);
    ribR.add(ribRMesh);
    joints.head.add(ribR);
    joints.rivalRibbonR = ribR;
  } else if (!isRival && joints.head) {
    // v59: Dynamic Shop-equipped Headband & Twin Ribbons for Player Hero
    const bandStyle = (typeof getEquippedBandColors === 'function') ? getEquippedBandColors() : { primary: '#16a34a', accent: '#f59e0b' };
    if (!RIG_SHARED.shopBandMats) RIG_SHARED.shopBandMats = {};
    const getBandMat = (hex) => {
      if (!RIG_SHARED.shopBandMats[hex]) {
        const m = new THREE.MeshStandardMaterial({ color: hex, roughness: 0.42, metalness: 0.12 });
        m.userData.shared = true;
        RIG_SHARED.shopBandMats[hex] = m;
      }
      return RIG_SHARED.shopBandMats[hex];
    };
    const pMat = getBandMat(bandStyle.primary);
    const aMat = getBandMat(bandStyle.accent);

    const band = new THREE.Mesh(RIG_SHARED.headbandGeo, pMat);
    band.userData.shared = true;
    band.rotation.x = Math.PI * 0.5 + 0.18;
    band.scale.set(1.02, 1.02, 0.88);
    band.position.set(0, 0.28, 0.01);
    joints.head.add(band);

    const hRibL = new THREE.Group();
    hRibL.position.set(-0.07, 0.27, -0.21);
    const hRibLMesh = new THREE.Mesh(RIG_SHARED.ribbonGeo, pMat);
    hRibLMesh.userData.shared = true;
    hRibLMesh.position.set(0, 0, -0.11);
    hRibL.add(hRibLMesh);
    joints.head.add(hRibL);
    joints.heroRibbonL = hRibL;

    const hRibR = new THREE.Group();
    hRibR.position.set(0.07, 0.27, -0.21);
    const hRibRMesh = new THREE.Mesh(RIG_SHARED.ribbonGeo, aMat);
    hRibRMesh.userData.shared = true;
    hRibRMesh.position.set(0, 0, -0.11);
    hRibR.add(hRibRMesh);
    joints.head.add(hRibR);
    joints.heroRibbonR = hRibR;
  }
}

function mountPlayerHero() {
  if (dynamicObjects.playerMesh) worldGroup.remove(dynamicObjects.playerMesh);
  if (dynamicObjects.contactShadow) worldGroup.remove(dynamicObjects.contactShadow);

  // 3-level animation rig: playerRig (ground/yaw) -> rollPivot (center of mass at y=0.58) -> heroInner
  const rig = new THREE.Group();
  const rollPivot = new THREE.Group();
  rollPivot.position.set(0, 0.58, 0);
  const hero = cloneScultaModel(selectedHeroId, 0.96);
  hero.position.set(0, -0.58, 0);
  rollPivot.add(hero);
  rig.add(rollPivot);
  rig.position.set(toWX(player.x), toWY(player.y, activeLevel.height), 0);
  worldGroup.add(rig);

  dynamicObjects.playerMesh = rig;
  dynamicObjects.rollPivot = rollPivot;

  // Soft grounded contact shadow (AO disc) directly under the hero
  const shMesh = new THREE.Mesh(
    RIG_SHARED.playerShadowGeo || (RIG_SHARED.playerShadowGeo = new THREE.PlaneGeometry(1.42, 1.02)),
    new THREE.MeshBasicMaterial({
      map: PROC_TEX.shadowDisc,
      transparent: true,
      opacity: 0.70,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2
    })
  );
  shMesh.rotation.x = -Math.PI / 2;
  shMesh.renderOrder = 1;
  shMesh.position.set(toWX(player.x), toWY(player.y, activeLevel.height) + 0.025, 0);
  worldGroup.add(shMesh);
  dynamicObjects.contactShadow = shMesh;

  const { parts, joints } = rigCharacterSkeleton(rig, hero);
  attachCharacterPolish(joints, parts, false);

  player.parts = parts;
  player.joints = joints;
  player.jointCount = Object.values(joints).filter(Boolean).length;
  player.anim = {
    runW: 0, airW: 0, rollW: 0, skidW: 0, landCushion: 0,
    s: {}, v: {}
  };

  const meta = MODEL_CATALOG.find((m) => m.id === selectedHeroId);
  document.getElementById('hero-pill').textContent = meta ? meta.name : 'Meadow Hamster';
}

// =========================================================================
// 6. QUEST UI & INTERACTIVE CONTEXT DOCK
// =========================================================================
