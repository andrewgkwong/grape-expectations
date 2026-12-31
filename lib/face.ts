import type { FaceLandmarker, NormalizedLandmark } from "@mediapipe/tasks-vision";

const MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";

let pending: Promise<FaceLandmarker> | null = null;

/** Loads the face tracker once. Runs on the GPU, or the CPU if that fails. */
export function loadFaceTracker(): Promise<FaceLandmarker> {
  pending ??= (async () => {
    const { FaceLandmarker, FilesetResolver } = await import("@mediapipe/tasks-vision");
    const files = await FilesetResolver.forVisionTasks();
    const create = (delegate: "GPU" | "CPU") =>
      FaceLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetPath: MODEL_URL, delegate },
        runningMode: "VIDEO",
        numFaces: 1,
      });
    return create("GPU").catch(() => create("CPU"));
  })().catch((error) => {
    pending = null; // let the player try again
    throw error;
  });
  return pending;
}

// Landmark numbers from MediaPipe's face mesh.
const FOREHEAD = 10;
const CHIN = 152;
const UPPER_LIP = 13;
const LOWER_LIP = 14;
const CORNER_A = 78;
const CORNER_B = 308;
const OUTER_LIPS = [
  61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185,
];
const INNER_LIPS = [
  78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308, 415, 310, 311, 312, 13, 82, 81, 80, 191,
];

export type Point = { x: number; y: number };

export type Mouth = {
  x: number;
  y: number;
  width: number;
  /** Gap between the lips. */
  gap: number;
  /** Gap divided by face height, so distance from the camera doesn't matter. */
  openness: number;
  outer: Point[];
  inner: Point[];
};

export function readMouth(
  landmarks: NormalizedLandmark[],
  toScreen: (p: NormalizedLandmark) => Point,
): Mouth {
  const at = (i: number) => toScreen(landmarks[i]);
  const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
  const top = at(UPPER_LIP);
  const bottom = at(LOWER_LIP);
  const gap = dist(top, bottom);
  return {
    x: (top.x + bottom.x) / 2,
    y: (top.y + bottom.y) / 2,
    width: dist(at(CORNER_A), at(CORNER_B)),
    gap,
    openness: gap / Math.max(1, dist(at(FOREHEAD), at(CHIN))),
    outer: OUTER_LIPS.map(at),
    inner: INNER_LIPS.map(at),
  };
}
