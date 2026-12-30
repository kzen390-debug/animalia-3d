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
    new THREE.PlaneGeometry(1.42, 1.02),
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

  // Index ALL articulated Sculta parts (excluding fur shells, which follow their parent mesh automatically)
  player.parts = {};
  hero.traverse((c) => {
    if (c.isMesh && c.name && !c.name.endsWith('_furshell')) {
      c.userData.basePos = c.position.clone();
      c.userData.baseRot = c.rotation.clone();
      c.userData.baseScale = c.scale.clone();
      player.parts[c.name] = c;
    }
  });

  // Build TRUE 15-Joint Articulated Skeletal Hierarchy:
  // 1:pelvis -> 2:chest -> 3:neck -> 4:head -> (5:earL, 6:earR)
  //   2:chest -> (7:shoulderL -> 8:elbowL, 9:shoulderR -> 10:elbowR)
  //   1:pelvis -> (11:hipL -> 12:kneeL, 13:hipR -> 14:kneeR, 15:tail)
  rig.updateMatrixWorld(true);
  const boxInParent = (parentGroup, mesh) => {
    parentGroup.updateMatrixWorld(true);
    const invP = new THREE.Matrix4().copy(parentGroup.matrixWorld).invert();
    return new THREE.Box3().setFromObject(mesh).applyMatrix4(invP);
  };
  const makeJoint = (parentGroup, posLocal, partNames) => {
    const existing = partNames.map(n => player.parts[n]).filter(Boolean);
    if (!existing.length) return null;
    const pivot = new THREE.Group();
    pivot.position.copy(posLocal);
    parentGroup.add(pivot);
    pivot.updateMatrixWorld(true);
    for (const m of existing) pivot.attach(m);
    return pivot;
  };

  const parts = player.parts;
  const joints = {};

  // Joint 1: Pelvis (Root Lower Torso)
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

  // Joint 2: Chest (Upper Torso, child of Pelvis — pivots at waist)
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

  // Joint 3: Neck / Explorer Neckerchief Collar (child of Chest) + Flowing Scarf Tails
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
        // Pivot at the knot end (+Z front/top of tail) so the trailing tip flutters freely behind!
        const sp = new THREE.Vector3((sb.min.x + sb.max.x) * 0.5, sb.max.y - 0.01, sb.max.z - 0.01);
        return makeJoint(joints.neck, sp, [tName]);
      };
      joints.scarfL = makeScarfTail('scarf_tail_l');
      joints.scarfR = makeScarfTail('scarf_tail_r');
    }
  }
  const neckParent = joints.neck || chestParent;

  // Joint 4: Head (Skull Base, child of Neck) + Joints 5 & 6: EarL, EarR (children of Head)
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

  // Helper for 2-Bone Articulated Limb Chain (Upper -> Lower + Extremity)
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
    // Single-segment fallback for other Sculta animals
    const upper = makeJoint(parentGroup, uPos, [upperName, lowerName, tipName]);
    return { upper, lower: null };
  };

  // Joints 7 & 8: Left Shoulder -> Left Elbow (children of Chest)
  const armChainL = makeTwoBoneLimb(chestParent, parts.upper_arm_l ? 'upper_arm_l' : 'arm_l', 'forearm_l', 'paw_l', 0.82, 0.82);
  joints.shoulderL = armChainL.upper;
  joints.elbowL = armChainL.lower;

  // Joints 9 & 10: Right Shoulder -> Right Elbow (children of Chest)
  const armChainR = makeTwoBoneLimb(chestParent, parts.upper_arm_r ? 'upper_arm_r' : 'arm_r', 'forearm_r', 'paw_r', 0.82, 0.82);
  joints.shoulderR = armChainR.upper;
  joints.elbowR = armChainR.lower;

  // Joints 11 & 12: Left Hip -> Left Knee (children of Pelvis)
  const legChainL = makeTwoBoneLimb(pelvisParent, parts.thigh_l ? 'thigh_l' : 'leg_l', 'shin_l', 'foot_l', 0.82, 0.84);
  joints.hipL = legChainL.upper;
  joints.kneeL = legChainL.lower;

  // Joints 13 & 14: Right Hip -> Right Knee (children of Pelvis)
  const legChainR = makeTwoBoneLimb(pelvisParent, parts.thigh_r ? 'thigh_r' : 'leg_r', 'shin_r', 'foot_r', 0.82, 0.84);
  joints.hipR = legChainR.upper;
  joints.kneeR = legChainR.lower;

  // Joint 15: Tail Root Pivot (child of Pelvis)
  const tailRef = parts.tail_base || parts.tail;
  if (tailRef) {
    const tb = boxInParent(pelvisParent, tailRef);
    const tp = new THREE.Vector3((tb.min.x + tb.max.x) * 0.5, (tb.min.y + tb.max.y) * 0.5, tb.min.z + 0.02);
    joints.tail = makeJoint(pelvisParent, tp, ['tail_base', 'tail', 'tail_tip']);
  }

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
