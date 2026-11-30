/** On-device pose tracking for armwrestling clips. Persisted in IndexedDB; never uploaded. */

export type TrackerSide = "a" | "b";

/** Normalized image landmark (0–1) plus MediaPipe visibility. */
export type TrackedPoint = { x: number; y: number; z: number; v: number };

export type TrackedPose = {
  /** 33 MediaPipe pose landmarks, normalized to the frame. */
  pose: TrackedPoint[];
  /** 21 MediaPipe hand landmarks for the arm nearest the opponent, if detected. */
  hand: TrackedPoint[] | null;
  handedness: "Left" | "Right" | null;
};

export type TrackerFrame = {
  t: number;
  /** Frame-left puller. */
  a: TrackedPose | null;
  /** Frame-right puller. */
  b: TrackedPose | null;
};

export type TrackerTracking = {
  /** Seconds between sampled frames. */
  sample_sec: number;
  aspect: number;
  frames: TrackerFrame[];
  detected: { a: number; b: number };
};

export type TrackerWindow = { start_sec: number; end_sec: number };

export type TrackerArmMetrics = {
  /** Elbow flexion angle at the elbow (0–180°). */
  elbow_deg: number | null;
  /** Straightness of the hand-elbow-shoulder axis: 180 − elbow angle. */
  axis_dev_deg: number | null;
  /** Forearm direction in frame degrees (y down). */
  forearm_deg: number | null;
  /** Signed hand angle off the forearm, thumb side (riser proxy). */
  riser_deg: number | null;
  /** Signed hand angle off the forearm, palm side (wrist flexion proxy). */
  wrist_flex_deg: number | null;
  /** 2D palm-width ratio; lower looks more pronated. */
  pronation_ratio: number | null;
  /** Direction of the back-pressure + internal-rotation resultant, frame degrees. */
  back_deg: number | null;
  /** Direction of the front-pressure (press) + internal-rotation resultant, frame degrees. */
  press_deg: number | null;
};

export type TrackerPullerSummary = {
  side: TrackerSide;
  samples: number;
  start: TrackerArmMetrics | null;
  end: TrackerArmMetrics | null;
  delta: {
    elbow_deg: number | null;
    riser_deg: number | null;
    wrist_flex_deg: number | null;
    pronation_ratio: number | null;
    back_deg: number | null;
    press_deg: number | null;
  } | null;
  elbow_series: { t: number; deg: number }[];
};

export type TrackerSummary = {
  start_sec: number;
  end_sec: number;
  a: TrackerPullerSummary;
  b: TrackerPullerSummary;
};

export type TrackerSession = {
  id: string;
  title: string;
  date: string;
  event_name: string;
  /** Puller on the left of the frame. */
  a_name: string;
  /** Puller on the right of the frame. */
  b_name: string;
  fps: number;
  duration_sec: number | null;
  aspect: number | null;
  video_name: string | null;
  video_url: string | null;
  video_stored: boolean;
  /** Round start marker and clip end; null until the user marks them and runs tracking. */
  window: TrackerWindow | null;
  tracking: TrackerTracking | null;
  created_at: string;
  updated_at: string;
};
