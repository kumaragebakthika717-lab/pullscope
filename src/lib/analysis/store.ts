"use client";

import { DEFAULT_ENDURANCE_ATTRIBUTES, type EnduranceAttribute } from "./endurance";
import type { EnduranceAnalysis, SpeedAnalysis } from "./types";
import type { TrackerSession } from "../tracker/types";

const DB_NAME = "pullscope-analysis";
const DB_VERSION = 4;
const LEGACY_SPEED = "speed_sessions";
const SPEED_ANALYSES = "speed_analyses";
const VIDEOS = "videos";
const ENDURANCE = "endurance_analyses";
const ENDURANCE_RUBRIC = "endurance_rubric";
const TRACKER = "tracker_sessions";

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") {
    return Promise.reject(new Error("This browser blocked local storage (IndexedDB)."));
  }
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (db.objectStoreNames.contains(LEGACY_SPEED)) db.deleteObjectStore(LEGACY_SPEED);
      if (!db.objectStoreNames.contains(SPEED_ANALYSES)) db.createObjectStore(SPEED_ANALYSES, { keyPath: "id" });
      if (!db.objectStoreNames.contains(VIDEOS)) db.createObjectStore(VIDEOS);
      if (!db.objectStoreNames.contains(ENDURANCE)) db.createObjectStore(ENDURANCE, { keyPath: "id" });
      if (!db.objectStoreNames.contains(ENDURANCE_RUBRIC)) db.createObjectStore(ENDURANCE_RUBRIC, { keyPath: "id" });
      if (!db.objectStoreNames.contains(TRACKER)) db.createObjectStore(TRACKER, { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not open local storage."));
  });
  return dbPromise;
}

async function run<T>(storeName: string, mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const request = fn(tx.objectStore(storeName));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Local storage request failed."));
    tx.onabort = () => reject(tx.error ?? new Error("Local storage transaction was aborted."));
  });
}

function write(storeName: string, fn: (store: IDBObjectStore) => void): Promise<void> {
  return openDb().then(
    (db) =>
      new Promise<void>((resolve, reject) => {
        const tx = db.transaction(storeName, "readwrite");
        fn(tx.objectStore(storeName));
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error("Local storage write failed."));
        tx.onabort = () => reject(tx.error ?? new Error("Local storage transaction was aborted."));
      }),
  );
}

/* ------------------------------ speed analysis ----------------------------- */

export async function listSpeedAnalyses(): Promise<SpeedAnalysis[]> {
  const rows = await run<SpeedAnalysis[]>(SPEED_ANALYSES, "readonly", (store) => store.getAll() as IDBRequest<SpeedAnalysis[]>);
  return rows.sort((a, b) => b.date.localeCompare(a.date) || b.updated_at.localeCompare(a.updated_at));
}

export async function getSpeedAnalysis(id: string): Promise<SpeedAnalysis | null> {
  const row = await run<SpeedAnalysis | undefined>(
    SPEED_ANALYSES,
    "readonly",
    (store) => store.get(id) as IDBRequest<SpeedAnalysis | undefined>,
  );
  return row ?? null;
}

export async function saveSpeedAnalysis(analysis: SpeedAnalysis): Promise<void> {
  await run(SPEED_ANALYSES, "readwrite", (store) => store.put(analysis));
}

export async function deleteSpeedAnalysis(id: string): Promise<void> {
  await run(SPEED_ANALYSES, "readwrite", (store) => store.delete(id));
  await deleteVideo(id).catch(() => undefined);
}

/* -------------------------------- endurance -------------------------------- */

export async function listEnduranceAnalyses(): Promise<EnduranceAnalysis[]> {
  const rows = await run<EnduranceAnalysis[]>(ENDURANCE, "readonly", (store) => store.getAll() as IDBRequest<EnduranceAnalysis[]>);
  return rows.sort((a, b) => b.date.localeCompare(a.date) || b.updated_at.localeCompare(a.updated_at));
}

export async function getEnduranceAnalysis(id: string): Promise<EnduranceAnalysis | null> {
  const row = await run<EnduranceAnalysis | undefined>(
    ENDURANCE,
    "readonly",
    (store) => store.get(id) as IDBRequest<EnduranceAnalysis | undefined>,
  );
  return row ?? null;
}

export async function saveEnduranceAnalysis(analysis: EnduranceAnalysis): Promise<void> {
  await run(ENDURANCE, "readwrite", (store) => store.put(analysis));
}

export async function deleteEnduranceAnalysis(id: string): Promise<void> {
  await run(ENDURANCE, "readwrite", (store) => store.delete(id));
  await deleteVideo(id).catch(() => undefined);
}

/* ----------------------------- endurance rubric ---------------------------- */

export async function listEnduranceRubric(): Promise<EnduranceAttribute[]> {
  const rows = await run<EnduranceAttribute[]>(ENDURANCE_RUBRIC, "readonly", (store) =>
    store.getAll() as IDBRequest<EnduranceAttribute[]>,
  );
  if (!rows.length) {
    await write(ENDURANCE_RUBRIC, (store) => {
      for (const attribute of DEFAULT_ENDURANCE_ATTRIBUTES) store.put(attribute);
    });
    return [...DEFAULT_ENDURANCE_ATTRIBUTES];
  }
  return rows.sort((a, b) => a.display_order - b.display_order || a.name.localeCompare(b.name));
}

export async function saveEnduranceAttribute(attribute: EnduranceAttribute): Promise<void> {
  await run(ENDURANCE_RUBRIC, "readwrite", (store) => store.put(attribute));
}

export async function deleteEnduranceAttribute(id: string): Promise<void> {
  await run(ENDURANCE_RUBRIC, "readwrite", (store) => store.delete(id));
}

export async function resetEnduranceRubric(): Promise<EnduranceAttribute[]> {
  await write(ENDURANCE_RUBRIC, (store) => {
    store.clear();
    for (const attribute of DEFAULT_ENDURANCE_ATTRIBUTES) store.put(attribute);
  });
  return [...DEFAULT_ENDURANCE_ATTRIBUTES];
}

/* --------------------------------- tracker --------------------------------- */

export async function listTrackerSessions(): Promise<TrackerSession[]> {
  const rows = await run<TrackerSession[]>(TRACKER, "readonly", (store) =>
    store.getAll() as IDBRequest<TrackerSession[]>,
  );
  return rows.sort((a, b) => b.date.localeCompare(a.date) || b.updated_at.localeCompare(a.updated_at));
}

export async function getTrackerSession(id: string): Promise<TrackerSession | null> {
  const row = await run<TrackerSession | undefined>(
    TRACKER,
    "readonly",
    (store) => store.get(id) as IDBRequest<TrackerSession | undefined>,
  );
  return row ?? null;
}

export async function saveTrackerSession(session: TrackerSession): Promise<void> {
  await run(TRACKER, "readwrite", (store) => store.put(session));
}

export async function deleteTrackerSession(id: string): Promise<void> {
  await run(TRACKER, "readwrite", (store) => store.delete(id));
  await deleteVideo(id).catch(() => undefined);
}

/* ---------------------------------- videos --------------------------------- */

export async function putVideo(id: string, blob: Blob): Promise<void> {
  await run(VIDEOS, "readwrite", (store) => store.put(blob, id));
}

export async function getVideo(id: string): Promise<Blob | null> {
  const blob = await run<Blob | undefined>(VIDEOS, "readonly", (store) => store.get(id) as IDBRequest<Blob | undefined>);
  return blob ?? null;
}

export async function deleteVideo(id: string): Promise<void> {
  await run(VIDEOS, "readwrite", (store) => store.delete(id));
}