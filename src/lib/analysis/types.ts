/** Local-only performance analysis domain. Persisted in IndexedDB; never sent to the server. */

export type SpeedDiscipline = "sprint" | "rounds" | "distance";

export type IntervalEntry = {
  distance_m: number | null;
  time_sec: number;
  rest_sec: number | null;
};

export type SpeedSession = {
  id: string;
  date: string;
  title: string;
  discipline: SpeedDiscipline;
  notes: string;
  intervals: IntervalEntry[];
  created_at: string;
  updated_at: string;
};

export type FpsSource = "detected" | "manual" | "default";

/**
 * One round of a match, timed from the referee's start signal.
 * `left_t` / `right_t` are video times of each puller's first move after the signal.
 */
export type ReactionRound = {
  id: string;
  /** Video time of the referee's start signal ("go"). */
  start_t: number;
  left_t: number | null;
  right_t: number | null;
};

export type SpeedAnalysis = {
  id: string;
  title: string;
  date: string;
  event_name: string;
  left_puller: string;
  right_puller: string;
  fps: number;
  fps_source: FpsSource;
  duration_sec: number | null;
  video_name: string | null;
  /** Streamed source URL. The video is not downloaded; YouTube or a direct MP4/WebM link. */
  video_url?: string | null;
  /** True when the video file itself is kept in IndexedDB on this device. */
  video_stored: boolean;
  rounds: ReactionRound[];
  created_at: string;
  updated_at: string;
};