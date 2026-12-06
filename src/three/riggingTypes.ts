export type JointId =
  | 'hips'
  | 'spine'
  | 'chest'
  | 'neck'
  | 'head'
  | 'eyeL'
  | 'eyeR'
  | 'nose'
  | 'mouth'
  | 'earL'
  | 'earR'
  | 'shoulderL'
  | 'elbowL'
  | 'wristL'
  | 'shoulderR'
  | 'elbowR'
  | 'wristR'
  | 'hipL'
  | 'kneeL'
  | 'ankleL'
  | 'hipR'
  | 'kneeR'
  | 'ankleR';

export type JointBodyGroup = 'spine' | 'left' | 'right' | 'face';

export type CameraAxisPreset = 'free' | 'front' | 'back' | 'right' | 'left';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export type JointPositionMap = Record<JointId, Vec3>;

export interface JointDescriptor {
  id: JointId;
  label: string;
  parent: JointId | null;
  mirrorPair: JointId | null;
  group: JointBodyGroup;
}

export const JOINT_DESCRIPTORS: JointDescriptor[] = [
  // 1. Spine & Head (5 joints — Yellow)
  { id: 'hips', label: 'Pinggul / Root (Hips)', parent: null, mirrorPair: null, group: 'spine' },
  { id: 'spine', label: 'Perut / Pinggang (Spine)', parent: 'hips', mirrorPair: null, group: 'spine' },
  { id: 'chest', label: 'Dada (Chest)', parent: 'spine', mirrorPair: null, group: 'spine' },
  { id: 'neck', label: 'Leher (Neck)', parent: 'chest', mirrorPair: null, group: 'spine' },
  { id: 'head', label: 'Tengah Kepala (Head)', parent: 'neck', mirrorPair: null, group: 'spine' },

  // 2. Facial Features (6 joints — Emerald Green, children of head)
  { id: 'eyeL', label: 'Mata Kiri', parent: 'head', mirrorPair: 'eyeR', group: 'face' },
  { id: 'eyeR', label: 'Mata Kanan', parent: 'head', mirrorPair: 'eyeL', group: 'face' },
  { id: 'nose', label: 'Hidung', parent: 'head', mirrorPair: null, group: 'face' },
  { id: 'mouth', label: 'Mulut / Rahang', parent: 'head', mirrorPair: null, group: 'face' },
  { id: 'earL', label: 'Telinga Kiri', parent: 'head', mirrorPair: 'earR', group: 'face' },
  { id: 'earR', label: 'Telinga Kanan', parent: 'head', mirrorPair: 'earL', group: 'face' },

  // 3. Left Arm (3 joints — Blue, +X)
  { id: 'shoulderL', label: 'Bahu Kiri', parent: 'chest', mirrorPair: 'shoulderR', group: 'left' },
  { id: 'elbowL', label: 'Siku Kiri', parent: 'shoulderL', mirrorPair: 'elbowR', group: 'left' },
  { id: 'wristL', label: 'Pergelangan Tangan Kiri', parent: 'elbowL', mirrorPair: 'wristR', group: 'left' },

  // 4. Right Arm (3 joints — Red, -X)
  { id: 'shoulderR', label: 'Bahu Kanan', parent: 'chest', mirrorPair: 'shoulderL', group: 'right' },
  { id: 'elbowR', label: 'Siku Kanan', parent: 'shoulderR', mirrorPair: 'elbowL', group: 'right' },
  { id: 'wristR', label: 'Pergelangan Tangan Kanan', parent: 'elbowR', mirrorPair: 'wristL', group: 'right' },

  // 5. Left Leg (3 joints — Blue, +X)
  { id: 'hipL', label: 'Pangkal Paha Kiri', parent: 'hips', mirrorPair: 'hipR', group: 'left' },
  { id: 'kneeL', label: 'Lutut Kiri', parent: 'hipL', mirrorPair: 'kneeR', group: 'left' },
  { id: 'ankleL', label: 'Pergelangan Kaki Kiri', parent: 'kneeL', mirrorPair: 'ankleR', group: 'left' },

  // 6. Right Leg (3 joints — Red, -X)
  { id: 'hipR', label: 'Pangkal Paha Kanan', parent: 'hips', mirrorPair: 'hipL', group: 'right' },
  { id: 'kneeR', label: 'Lutut Kanan', parent: 'hipR', mirrorPair: 'kneeL', group: 'right' },
  { id: 'ankleR', label: 'Pergelangan Kaki Kanan', parent: 'kneeR', mirrorPair: 'ankleL', group: 'right' },
];

export interface BoneConnection {
  from: JointId;
  to: JointId;
  group: JointBodyGroup;
}

export const BONE_CONNECTIONS: BoneConnection[] = [
  // Spine & Head (Yellow)
  { from: 'hips', to: 'spine', group: 'spine' },
  { from: 'spine', to: 'chest', group: 'spine' },
  { from: 'chest', to: 'neck', group: 'spine' },
  { from: 'neck', to: 'head', group: 'spine' },

  // Face (Green)
  { from: 'head', to: 'eyeL', group: 'face' },
  { from: 'head', to: 'eyeR', group: 'face' },
  { from: 'head', to: 'nose', group: 'face' },
  { from: 'head', to: 'mouth', group: 'face' },
  { from: 'head', to: 'earL', group: 'face' },
  { from: 'head', to: 'earR', group: 'face' },

  // Left Arm & Leg (Blue)
  { from: 'chest', to: 'shoulderL', group: 'left' },
  { from: 'shoulderL', to: 'elbowL', group: 'left' },
  { from: 'elbowL', to: 'wristL', group: 'left' },
  { from: 'hips', to: 'hipL', group: 'left' },
  { from: 'hipL', to: 'kneeL', group: 'left' },
  { from: 'kneeL', to: 'ankleL', group: 'left' },

  // Right Arm & Leg (Red)
  { from: 'chest', to: 'shoulderR', group: 'right' },
  { from: 'shoulderR', to: 'elbowR', group: 'right' },
  { from: 'elbowR', to: 'wristR', group: 'right' },
  { from: 'hips', to: 'hipR', group: 'right' },
  { from: 'hipR', to: 'kneeR', group: 'right' },
  { from: 'kneeR', to: 'ankleR', group: 'right' },
];

/**
 * Detailed posing sliders for face, head, torso, arms, and legs.
 */
export interface BoneTestPoseDegrees {
  // Face & Head
  headPitch: number;      // Angguk (-90..90)
  headYaw: number;        // Geleng (-90..90)
  headRoll: number;       // Miring kepala (-90..90)
  eyesLookX: number;      // Lirik mata horizontal (-45..45)
  eyesLookY: number;      // Lirik mata vertikal (-45..45)
  mouthOpen: number;      // Buka mulut (0..60)
  noseTwitch: number;     // Gerak hidung (-45..45)
  earsWiggle: number;     // Goyang telinga (-45..45)

  // Torso
  chestPitch: number;     // Tekuk dada depan/belakang (-60..60)
  chestRoll: number;      // Miring badan samping (-45..45)
  waistTwist: number;     // Putar pinggang (-75..75)

  // Arms
  shoulderLiftL: number;  // Angkat bahu kiri ke samping (-45..110)
  shoulderLiftR: number;  // Angkat bahu kanan ke samping (-45..110)
  shoulderSwingL: number; // Ayun bahu kiri depan/belakang (-90..90)
  shoulderSwingR: number; // Ayun bahu kanan depan/belakang (-90..90)
  elbowL: number;         // Tekuk siku kiri (0..140)
  elbowR: number;         // Tekuk siku kanan (0..140)
  wristPitchL: number;    // Tekuk pergelangan kiri (-70..70)
  wristPitchR: number;    // Tekuk pergelangan kanan (-70..70)
  wristYawL: number;      // Lambaian pergelangan kiri (-60..60)
  wristYawR: number;      // Lambaian pergelangan kanan (-60..60)

  // Legs
  hipSwingL: number;      // Ayun paha kiri depan/belakang (-80..90)
  hipSwingR: number;      // Ayun paha kanan depan/belakang (-80..90)
  hipSpreadL: number;     // Buka paha kiri ke samping (-20..60)
  hipSpreadR: number;     // Buka paha kanan ke samping (-20..60)
  kneeL: number;          // Tekuk lutut kiri (0..130)
  kneeR: number;          // Tekuk lutut kanan (0..130)
  anklePitchL: number;    // Tekuk pergelangan kaki kiri (-50..50)
  anklePitchR: number;    // Tekuk pergelangan kaki kanan (-50..50)
}

export function createZeroBoneTestPose(): BoneTestPoseDegrees {
  return {
    headPitch: 0,
    headYaw: 0,
    headRoll: 0,
    eyesLookX: 0,
    eyesLookY: 0,
    mouthOpen: 0,
    noseTwitch: 0,
    earsWiggle: 0,

    chestPitch: 0,
    chestRoll: 0,
    waistTwist: 0,

    shoulderLiftL: 0,
    shoulderLiftR: 0,
    shoulderSwingL: 0,
    shoulderSwingR: 0,
    elbowL: 0,
    elbowR: 0,
    wristPitchL: 0,
    wristPitchR: 0,
    wristYawL: 0,
    wristYawR: 0,

    hipSwingL: 0,
    hipSwingR: 0,
    hipSpreadL: 0,
    hipSpreadR: 0,
    kneeL: 0,
    kneeR: 0,
    anklePitchL: 0,
    anklePitchR: 0,
  };
}

export interface PosePreset {
  id: string;
  name: string;
  pose: Partial<BoneTestPoseDegrees>;
}

export const POSE_PRESETS: PosePreset[] = [
  {
    id: 'neutral',
    name: 'Pose Netral',
    pose: createZeroBoneTestPose(),
  },
  {
    id: 't-pose',
    name: 'T-Pose',
    pose: {
      shoulderLiftL: 90,
      shoulderLiftR: 90,
      shoulderSwingL: 0,
      shoulderSwingR: 0,
      elbowL: 0,
      elbowR: 0,
      hipSpreadL: 0,
      hipSpreadR: 0,
      kneeL: 0,
      kneeR: 0,
    },
  },
  {
    id: 'a-pose',
    name: 'A-Pose',
    pose: {
      shoulderLiftL: 45,
      shoulderLiftR: 45,
      shoulderSwingL: 0,
      shoulderSwingR: 0,
      elbowL: 0,
      elbowR: 0,
      hipSpreadL: 12,
      hipSpreadR: 12,
      kneeL: 0,
      kneeR: 0,
    },
  },
  {
    id: 'combat',
    name: 'Siaga Bela Diri',
    pose: {
      headPitch: 5,
      headYaw: 10,
      chestPitch: 12,
      waistTwist: 18,
      shoulderLiftL: 35,
      shoulderLiftR: 25,
      shoulderSwingL: -30,
      shoulderSwingR: -15,
      elbowL: 75,
      elbowR: 85,
      wristPitchL: 20,
      wristPitchR: 25,
      hipSwingL: 25,
      hipSwingR: -25,
      hipSpreadL: 15,
      hipSpreadR: 15,
      kneeL: 35,
      kneeR: 25,
      anklePitchL: -10,
      anklePitchR: 15,
    },
  },
  {
    id: 'waving',
    name: 'Melambai Ceria',
    pose: {
      headPitch: -8,
      headRoll: 10,
      mouthOpen: 18,
      eyesLookY: -10,
      shoulderLiftL: 105,
      shoulderSwingL: -15,
      elbowL: 95,
      wristYawL: 35,
      shoulderLiftR: 15,
      elbowR: 10,
      hipSpreadL: 8,
      hipSpreadR: 8,
    },
  },
  {
    id: 'sitting',
    name: 'Duduk Santai',
    pose: {
      chestPitch: 8,
      shoulderLiftL: 15,
      shoulderLiftR: 15,
      elbowL: 45,
      elbowR: 45,
      wristPitchL: -20,
      wristPitchR: -20,
      hipSwingL: 85,
      hipSwingR: 85,
      hipSpreadL: 12,
      hipSpreadR: 12,
      kneeL: 88,
      kneeR: 88,
    },
  },
  {
    id: 'squat',
    name: 'Jongkok Ancang-ancang',
    pose: {
      headPitch: -10,
      chestPitch: 35,
      shoulderLiftL: 20,
      shoulderLiftR: 20,
      shoulderSwingL: -25,
      shoulderSwingR: -25,
      elbowL: 55,
      elbowR: 55,
      hipSwingL: 65,
      hipSwingR: 65,
      hipSpreadL: 22,
      hipSpreadR: 22,
      kneeL: 95,
      kneeR: 95,
      anklePitchL: -25,
      anklePitchR: -25,
    },
  },
];
