/**
 * Evidence base for Tracker Lab, compiled from published armwrestling research,
 * pose-estimation validation and coaching taxonomy. Shown in the module so every
 * claim can be checked; the grades tell you how far to trust each line.
 */

export type TrackerResearchGrade = "peer-reviewed" | "conference" | "coaching" | "tooling";

export type TrackerResearchEntry = {
  title: string;
  finding: string;
  source: string;
  year: string;
  grade: TrackerResearchGrade;
  url: string;
};

export const TRACKER_RESEARCH: TrackerResearchEntry[] = [
  {
    title: "The hand–elbow–shoulder axis is what injury video studies measure",
    finding:
      "Across 74 tournament videos (148 competitors), wrist–elbow–shoulder misalignment appeared in 81.1% of the pullers who fractured, and 62.2% of fractures happened in the defensive zone. The authors tie the broken axis to torsional load on the humerus — exactly the angle this module tracks.",
    source: "Öğümsöğütlü & Özcan, BMC Sports Sci Med Rehabil 18:338",
    year: "2026",
    grade: "peer-reviewed",
    url: "https://doi.org/10.1186/s13102-026-01763-0",
  },
  {
    title: "Armwrestlers over-develop shoulder internal rotation",
    finding:
      "Biodex isokinetic testing of 17 international armwrestlers found an internal/external rotation ratio of 57% (power) and 58% (strength), against norms of 66% and 64%. The internal rotators dominate — one reason the top-roll/riser side of the hand is worth tracking.",
    source: "Gonzaga et al., Acta Ortop Bras",
    year: "2026",
    grade: "peer-reviewed",
    url: "https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=ANALYSIS%20OF%20SHOULDER%20ROTATOR%20TRAINING%20BY%20ARM%20WRESTLERS",
  },
  {
    title: "Short bursts and long holds demand different capacities",
    finding:
      "Compared with strength-trained athletes, arm wrestlers showed greater forearm hypertrophy (ES 1.54), higher peak elbow-flexor torque, and a rate-of-force-development edge only in the short test. In a 20 s sustained isometric hold they deoxygenated more (NIRS). Burst power and sustained holding separate early.",
    source: "Coletta et al., J Strength Cond Res (PMID 40030076)",
    year: "2025",
    grade: "peer-reviewed",
    url: "https://pubmed.ncbi.nlm.nih.gov/40030076/",
  },
  {
    title: "EMG depends on load and arm position, not on the force produced",
    finding:
      "In 10 trained volunteers simulating armwrestling, pectoralis major and flexor carpi ulnaris were the main agonists while biceps and pronator teres were secondary. Activity tracked load and limb position — not the force output. Visible effort is a poor force proxy, which is why this module reports geometry, not effort.",
    source: "Silva et al., J Electromyogr Kinesiol 19(6)",
    year: "2009",
    grade: "peer-reviewed",
    url: "https://pubmed.ncbi.nlm.nih.gov/19091596/",
  },
  {
    title: "Table force is measured with a fixed strain-gauge dynamometer",
    finding:
      "Elite 80–100 kg armwrestlers were tested on an FL1K 0.5–1000 N electric strain-gauge dynamometer bolted to the table, across finger-flexion, hammer, hook and hand-bend efforts. Real force numbers come from instruments like this — video alone cannot produce newtons.",
    source: "Comparative analysis of elite armwrestlers' efforts, TMFV",
    year: "2023",
    grade: "peer-reviewed",
    url: "https://tmfv.com.ua/journal/article/view/2443",
  },
  {
    title: "MediaPipe is within marker-based error for slow, clean movement",
    finding:
      "Validation against IMU and optical motion capture found no significant range-of-motion differences for MediaPipe tracking in low-speed clinical tasks, but called out self-occlusion, loose clothing, lighting and fast movement as error sources. Armwrestling is fast — treat every angle as an estimate, not a measurement.",
    source: "Armstrong et al., arXiv 2503.14760",
    year: "2025",
    grade: "peer-reviewed",
    url: "https://arxiv.org/abs/2503.14760",
  },
  {
    title: "Pose and hand landmark models run on-device",
    finding:
      "MediaPipe Pose Landmarker returns 33 landmarks (shoulders 11/12, elbows 13/14, wrists 15/16) with world coordinates in metres; Hand Landmarker returns 21 landmarks (wrist 0, index MCP 5, middle MCP 9, pinky MCP 17). Web builds run in VIDEO/IMAGE mode through WASM and download the model once.",
    source: "Google AI Edge — MediaPipe Pose & Hand Landmarker docs",
    year: "2026",
    grade: "tooling",
    url: "https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker",
  },
  {
    title: "Back pressure, side pressure and press are coaching terms",
    finding:
      "Coaching guides define back pressure as pulling the opponent's hand toward your own shoulder, side pressure as driving laterally, and press as loading the opponent's hand down and forward; riser and pronation describe wrist radial deviation and forearm rotation. These names are standards in the sport but are not all quantified in peer-reviewed work.",
    source: "TAWF technique guide; VOA Armwrestling training guide",
    year: "2024–2026",
    grade: "coaching",
    url: "https://www.tawf.ca/league/learn/arm-wrestling-techniques",
  },
];

export const TRACKER_LIMITS = [
  "Force, torque and EMG are not measured. The vector panel shows the directions of equal-weight kinematic components — no newtons.",
  "Internal rotation is estimated from a 2D forearm perpendicular; true humeral rotation needs depth, markers or motion capture.",
  "Pronation is a palm-width ratio from 21 hand landmarks: the weakest signal here. Read it as a trend, not a number.",
  "The pulling arm is taken as the inner arm nearest the opponent. Mirrored footage or side-on angles can swap which arm is tracked.",
  "Clasped hands, straps, elbows and torsos occlude landmarks. Frames with low visibility are skipped rather than guessed.",
  "YouTube and cross-origin video cannot be read in the browser. Use an uploaded file or a direct MP4/WebM link.",
  "Camera angle, lens distortion and zoom change both angles and vector directions. Compare rounds filmed the same way.",
];

export const TRACKER_VECTOR_MODEL = [
  "Back-pressure resultant = unit(vector from wrist toward your own shoulder) + unit(internal-rotation direction).",
  "Press resultant = unit(constant downward, i.e. toward the table) + the same internal-rotation direction.",
  "Internal-rotation direction = perpendicular to the forearm, pointing down the frame (the way a top-roll turn sends the wrist).",
  "They are directions, not forces: both components carry equal weight because video has no magnitude. Measure with a load cell to scale them.",
  "Shift = circular difference between the averaged first 0.6 s after the start and the last 0.6 s before the end.",
];
