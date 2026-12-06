import * as THREE from 'three';

function createLimbMesh(
  from: THREE.Vector3,
  to: THREE.Vector3,
  radiusTop: number,
  radiusBottom: number,
  material: THREE.Material,
): THREE.Mesh {
  const dir = new THREE.Vector3().subVectors(to, from);
  const length = Math.max(dir.length(), 0.001);
  const geom = new THREE.CylinderGeometry(radiusTop, radiusBottom, length, 16, 6);
  const mesh = new THREE.Mesh(geom, material);
  mesh.position.copy(from).add(to).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return mesh;
}

/**
 * Builds a composite stylized chibi-hero character (facing +Z, soles flush at y = 0, height = 2.0)
 * sculpted directly along the 23-joint skeleton (hips, spine, chest, neck, head, face, arms, legs)
 * so every joint pin sits cleanly at its anatomical pivot and bends naturally.
 */
export function createChibiFallbackCharacter(): THREE.Group {
  const chibi = new THREE.Group();
  chibi.name = 'ChibiFallbackCharacter';

  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xfde2c8,
    roughness: 0.62,
    metalness: 0.02,
  });
  const tunicMat = new THREE.MeshStandardMaterial({
    color: 0x2563eb,
    roughness: 0.78,
    metalness: 0.04,
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.7,
    metalness: 0.06,
  });
  const collarMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    roughness: 0.52,
    metalness: 0.05,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.44,
    metalness: 0.08,
    side: THREE.DoubleSide,
  });
  const bootMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.35,
    metalness: 0.18,
  });
  const buckleMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.22,
    metalness: 0.82,
  });
  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.14,
    metalness: 0.12,
  });
  const eyeHighlightMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
  });
  const cheekMat = new THREE.MeshStandardMaterial({
    color: 0xfda4af,
    roughness: 0.85,
    metalness: 0.0,
  });

  // 1. Boots & Ankles (soles flush at y = 0.00, ankles at y = 0.11)
  const bootGeo = new THREE.CapsuleGeometry(0.062, 0.072, 8, 16);
  const leftBoot = new THREE.Mesh(bootGeo, bootMat);
  leftBoot.position.set(0.11, 0.062, 0.032);
  leftBoot.rotation.x = Math.PI * 0.48;
  chibi.add(leftBoot);

  const rightBoot = new THREE.Mesh(bootGeo, bootMat);
  rightBoot.position.set(-0.11, 0.062, 0.032);
  rightBoot.rotation.x = Math.PI * 0.48;
  chibi.add(rightBoot);

  // 2. Articulated Legs: Hip (0.93) -> Knee (0.52) -> Ankle (0.11)
  const legJointGeo = new THREE.SphereGeometry(0.058, 14, 12);
  const hipCapGeo = new THREE.SphereGeometry(0.065, 14, 12);
  const ankleCapGeo = new THREE.SphereGeometry(0.048, 14, 12);

  for (const side of [1, -1] as const) {
    const hip = new THREE.Vector3(side * 0.105, 0.93, 0.0);
    const knee = new THREE.Vector3(side * 0.108, 0.52, 0.006);
    const ankle = new THREE.Vector3(side * 0.11, 0.11, 0.0);

    const hipCap = new THREE.Mesh(hipCapGeo, pantsMat);
    hipCap.position.copy(hip);
    chibi.add(hipCap);

    const thigh = createLimbMesh(knee, hip, 0.065, 0.056, pantsMat);
    chibi.add(thigh);

    const kneeCap = new THREE.Mesh(legJointGeo, pantsMat);
    kneeCap.position.copy(knee);
    chibi.add(kneeCap);

    const shin = createLimbMesh(ankle, knee, 0.056, 0.048, pantsMat);
    chibi.add(shin);

    const ankleCap = new THREE.Mesh(ankleCapGeo, bootMat);
    ankleCap.position.copy(ankle);
    chibi.add(ankleCap);
  }

  // 3. Sculpted Torso / Tunic (hips 1.00, waist/spine 1.18, chest 1.44, neck pinch 1.66)
  const lathePoints: THREE.Vector2[] = [];
  const profile: Array<[number, number]> = [
    [0.0, 0.88],
    [0.155, 0.9],
    [0.176, 0.95],
    [0.178, 1.0],
    [0.168, 1.09],
    [0.162, 1.18],
    [0.176, 1.28],
    [0.194, 1.38],
    [0.198, 1.44],
    [0.192, 1.52],
    [0.176, 1.58],
    [0.135, 1.63],
    [0.088, 1.655],
    [0.066, 1.67],
    [0.0, 1.68],
  ];
  for (const [r, y] of profile) {
    lathePoints.push(new THREE.Vector2(r, y));
  }
  const torsoGeo = new THREE.LatheGeometry(lathePoints, 28);
  const torso = new THREE.Mesh(torsoGeo, tunicMat);
  chibi.add(torso);

  // Dedicated skin neck column connecting collar (1.66) into head skull (1.76)
  const neckGeo = new THREE.CylinderGeometry(0.062, 0.068, 0.14, 18);
  const neckMesh = new THREE.Mesh(neckGeo, skinMat);
  neckMesh.position.set(0, 1.7, 0.004);
  chibi.add(neckMesh);

  // Belt accent right at Hips / Root (y = 1.00)
  const beltGeo = new THREE.TorusGeometry(0.18, 0.024, 10, 24);
  const belt = new THREE.Mesh(beltGeo, bootMat);
  belt.rotation.x = Math.PI / 2;
  belt.position.set(0, 1.0, 0);
  chibi.add(belt);

  // Collar / Scarf accent right at Neck base (y = 1.65)
  const collarGeo = new THREE.TorusGeometry(0.09, 0.025, 12, 24);
  const collar = new THREE.Mesh(collarGeo, collarMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 1.65, 0.004);
  chibi.add(collar);

  // 4. Articulated Arms: Shoulder (1.535) -> Elbow (1.29) -> Wrist (1.055) -> Hand (1.005)
  const shoulderCapGeo = new THREE.SphereGeometry(0.052, 16, 12);
  const elbowCapGeo = new THREE.SphereGeometry(0.048, 14, 12);
  const wristCuffGeo = new THREE.SphereGeometry(0.042, 12, 10);
  const handGeo = new THREE.SphereGeometry(0.05, 14, 12);

  for (const side of [1, -1] as const) {
    const shoulder = new THREE.Vector3(side * 0.244, 1.535, 0.0);
    const elbow = new THREE.Vector3(side * 0.274, 1.29, -0.008);
    const wrist = new THREE.Vector3(side * 0.296, 1.055, 0.014);
    const handPos = new THREE.Vector3(side * 0.302, 1.005, 0.02);

    const shoulderCap = new THREE.Mesh(shoulderCapGeo, tunicMat);
    shoulderCap.position.copy(shoulder);
    chibi.add(shoulderCap);

    const upperArm = createLimbMesh(elbow, shoulder, 0.052, 0.048, tunicMat);
    chibi.add(upperArm);

    const elbowCap = new THREE.Mesh(elbowCapGeo, tunicMat);
    elbowCap.position.copy(elbow);
    chibi.add(elbowCap);

    const forearm = createLimbMesh(wrist, elbow, 0.048, 0.041, tunicMat);
    chibi.add(forearm);

    const wristCuff = new THREE.Mesh(wristCuffGeo, tunicMat);
    wristCuff.position.copy(wrist);
    chibi.add(wristCuff);

    const hand = new THREE.Mesh(handGeo, skinMat);
    hand.position.copy(handPos);
    chibi.add(hand);
  }

  // 5. Sleek Mini Backpack hugging upper back (doesn't distort spine Z bounds)
  const packGeo = new THREE.CapsuleGeometry(0.095, 0.14, 8, 16);
  const backpack = new THREE.Mesh(packGeo, collarMat);
  backpack.position.set(0, 1.38, -0.185);
  backpack.scale.set(1.05, 1.0, 0.55);
  chibi.add(backpack);

  const claspGeo = new THREE.BoxGeometry(0.09, 0.035, 0.025);
  const clasp = new THREE.Mesh(claspGeo, buckleMat);
  clasp.position.set(0, 1.42, -0.235);
  chibi.add(clasp);

  // 6. Head & Hair Crest (head pivot ~1.78, skull center 1.855, hair top 2.00)
  const headGeo = new THREE.SphereGeometry(0.155, 28, 22);
  const head = new THREE.Mesh(headGeo, skinMat);
  head.position.set(0, 1.85, 0.008);
  head.scale.set(1.12, 0.95, 1.02);
  chibi.add(head);

  const hairCapGeo = new THREE.SphereGeometry(0.163, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.54);
  const hairCap = new THREE.Mesh(hairCapGeo, hairMat);
  hairCap.position.set(0, 1.856, -0.004);
  hairCap.rotation.x = -0.18;
  hairCap.scale.set(1.13, 0.97, 1.03);
  chibi.add(hairCap);

  const tuftGeo = new THREE.ConeGeometry(0.036, 0.072, 12);
  const tuft = new THREE.Mesh(tuftGeo, hairMat);
  tuft.position.set(0.012, 1.99, 0.01);
  tuft.rotation.z = -0.28;
  tuft.rotation.x = 0.14;
  chibi.add(tuft);

  // 7. Expressive Facial Features aligned to the 6 facial rigging joints
  const eyeGeo = new THREE.SphereGeometry(0.025, 14, 12);
  const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
  leftEye.position.set(0.062, 1.845, 0.158);
  leftEye.scale.set(0.9, 1.25, 0.6);
  chibi.add(leftEye);

  const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
  rightEye.position.set(-0.062, 1.845, 0.158);
  rightEye.scale.set(0.9, 1.25, 0.6);
  chibi.add(rightEye);

  const hlGeo = new THREE.SphereGeometry(0.008, 8, 8);
  const leftHl = new THREE.Mesh(hlGeo, eyeHighlightMat);
  leftHl.position.set(0.068, 1.857, 0.174);
  chibi.add(leftHl);

  const rightHl = new THREE.Mesh(hlGeo, eyeHighlightMat);
  rightHl.position.set(-0.056, 1.857, 0.174);
  chibi.add(rightHl);

  const cheekGeo = new THREE.SphereGeometry(0.022, 12, 10);
  const leftCheek = new THREE.Mesh(cheekGeo, cheekMat);
  leftCheek.position.set(0.105, 1.798, 0.136);
  leftCheek.scale.set(1.1, 0.65, 0.45);
  chibi.add(leftCheek);

  const rightCheek = new THREE.Mesh(cheekGeo, cheekMat);
  rightCheek.position.set(-0.105, 1.798, 0.136);
  rightCheek.scale.set(1.1, 0.65, 0.45);
  chibi.add(rightCheek);

  const noseMat = new THREE.MeshStandardMaterial({
    color: 0xfcbda2,
    roughness: 0.65,
    metalness: 0.02,
  });
  const noseGeo = new THREE.SphereGeometry(0.016, 12, 10);
  const nose = new THREE.Mesh(noseGeo, noseMat);
  nose.position.set(0, 1.805, 0.178);
  nose.scale.set(0.9, 0.9, 1.2);
  chibi.add(nose);

  const mouthMat = new THREE.MeshStandardMaterial({
    color: 0xe11d48,
    roughness: 0.45,
    metalness: 0.05,
  });
  const mouthGeo = new THREE.CapsuleGeometry(0.012, 0.024, 8, 12);
  const mouth = new THREE.Mesh(mouthGeo, mouthMat);
  mouth.position.set(0, 1.755, 0.162);
  mouth.rotation.z = Math.PI / 2;
  chibi.add(mouth);

  const earGeo = new THREE.SphereGeometry(0.036, 14, 12);
  const leftEar = new THREE.Mesh(earGeo, skinMat);
  leftEar.position.set(0.174, 1.835, 0.008);
  leftEar.scale.set(0.65, 1.05, 0.85);
  chibi.add(leftEar);

  const rightEar = new THREE.Mesh(earGeo, skinMat);
  rightEar.position.set(-0.174, 1.835, 0.008);
  rightEar.scale.set(0.65, 1.05, 0.85);
  chibi.add(rightEar);

  return chibi;
}
