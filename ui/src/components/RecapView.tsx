import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  EyeOff,
  Loader2,
  Maximize2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Share2,
  Sparkles,
  X,
} from 'lucide-react';
import { MonitorModel } from '../model/monitorModel';
import {
  buildRecapSessions,
  mergeRecapYearNotes,
  recapNotesScopeKey,
  selectScopedRecapHistory,
} from '../recapState.js';
import type {
  MonitorStats,
  RecapHistoryPayload,
  RecapPrefs,
  RecapState,
  SubscriptionsPayload,
} from '../types/monitor';
import {
  formatRecapCost,
  formatRecapCostInFull,
  formatRecapDuration,
  localTodayKey,
  recapVendorColor,
  tRecap,
} from '../utils/recapI18n';
import { computeRecapYearValues } from '../utils/recapValues';
import { prefersReducedMotion } from '../utils/motion';
import { usePrefersReducedMotion } from '../hooks/useReducedMotion';

interface RecapViewProps {
  stats: MonitorStats | null;
  subscriptions: SubscriptionsPayload | null;
  recap: RecapState;
  deviceId: string;
  connectionUrl: string;
  foreground: boolean;
  resolvedTheme: string;
  autoPlayFromStart?: boolean;
  onConsumeAutoPlay?: () => void;
  onBack: () => void;
  onQueryHistory: () => void;
  onCancelHistory: () => void;
  onSaveRecapPrefs: (next: RecapPrefs) => void;
  onExportCard: (dataUrl: string, filename: string, mode: 'save' | 'share') => void;
}

const HOLD_SECONDS: Record<string, number> = {
  open: 5,
  year: 6.5,
  agent: 8,
  tools: 8,
  models: 8.5,
  clock: 6.5,
  peak: 9,
  projects: 7.5,
  output: 7,
  value: 7,
};
const ASK_SECONDS = { clock: 7, output: 3.6 };
const NAMED_CHAPTERS = new Set(['peak', 'projects']);
const RATIOS = ['4:5', '1:1', '16:9'] as const;
type CardRatio = (typeof RATIOS)[number];
const LINE_PX = 100;
const CORE_PX = 200;

function clamp(x: number, lo = 0, hi = 1): number {
  return Math.min(hi, Math.max(lo, x));
}

function rgbOf(value: string): number[] {
  const parts = String(value).match(/[\d.]+/g) || [];
  const scale = String(value).startsWith('color(') ? 1 : 255;
  return [0, 1, 2].map((i) => clamp(Number(parts[i] || 0) / scale));
}

function hexRgb(hex: string): number[] {
  const h = String(hex || '').replace('#', '');
  const full = h.length === 3 ? [...h].map((c) => c + c).join('') : h.padEnd(6, '0');
  return [0, 2, 4].map((i) => (parseInt(full.slice(i, i + 2), 16) || 0) / 255);
}

function luma(c: number[]): number {
  return c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
}

function legible(rgb: number[], light: boolean, ink: number[]): number[] {
  const l = luma(rgb);
  const flat = Math.max(...rgb) - Math.min(...rgb) < 0.08;
  if (flat) return light ? (l > 0.55 ? ink : rgb) : l < 0.5 ? ink : rgb;
  if (light && l > 0.42) return rgb.map((v) => v * (0.42 / l));
  if (!light && l < 0.3) {
    const k = (0.3 - l) / (1 - l);
    return rgb.map((v) => v + (1 - v) * k);
  }
  return rgb;
}

function glyphPoints(text: string, font: string): Float32Array {
  const w = 900;
  const h = 400;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return new Float32Array(0);
  ctx.font = `700 330px ${font}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  const box = ctx.measureText(text);
  const scale = Math.min(1, (w - 20) / Math.max(1, box.width));
  ctx.setTransform(scale, 0, 0, scale, w / 2, h / 2 + (box.actualBoundingBoxAscent * scale) / 2);
  ctx.fillText(text, 0, 0);
  const alpha = ctx.getImageData(0, 0, w, h).data;
  const on = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < w && y < h && alpha[(y * w + x) * 4 + 3] > 127;
  const fill: number[] = [];
  const edge: number[] = [];
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (!on(x, y)) continue;
      const rim = !on(x - 2, y) || !on(x + 2, y) || !on(x, y - 2) || !on(x, y + 2);
      (rim ? edge : fill).push((x / w - 0.5) * 2.5, (0.5 - y / h) * 2.5 * (h / w));
    }
  }
  const copies = edge.length ? Math.max(1, Math.round((fill.length * 0.5) / edge.length)) : 0;
  const out = new Float32Array(fill.length + edge.length * copies);
  out.set(fill);
  for (let i = 0; i < copies; i += 1) out.set(edge, fill.length + i * edge.length);
  return out;
}

/**
 * Preflight check for mobile WebGL2 drivers (Adreno/Mali/PowerVR/SwiftShader).
 * Verifies that RGBA16F floating-point framebuffers with additive blending actually
 * complete before handing WebGL2 to upstream `engine.js`; if a driver advertises
 * `EXT_color_buffer_float` yet fails FBO completeness, we cleanly steer `engine.js`
 * onto its built-in Canvas 2D fallback instead of rendering a blank stage.
 */
function supportsRecapWebGL2(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const probe = document.createElement('canvas');
    probe.width = 4;
    probe.height = 4;
    const gl = probe.getContext('webgl2', {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      failIfMajorPerformanceCaveat: true,
      powerPreference: 'default',
    });
    if (!gl || !gl.getExtension('EXT_color_buffer_float')) return false;
    const tex = gl.createTexture();
    const fb = gl.createFramebuffer();
    if (!tex || !fb) return false;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, 4, 4);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    const complete = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(fb);
    gl.deleteTexture(tex);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return complete;
  } catch {
    return false;
  }
}

/**
 * Lightweight numeric fingerprint of recap inputs, matching upstream `weigh()` + `outgrown()`.
 * Prevents 5-second foreground `/api/stats` polling from resetting active animations or rebuilding 40k+ particles.
 */
function weighRecapData(
  history: RecapHistoryPayload | null,
  stats: MonitorStats | null,
  deviceId: string,
  values: Record<string, { multiple?: number }> | null,
): number[] {
  const sum = (rows: any[] | undefined, pick: (row: any) => unknown) =>
    (rows || []).reduce((acc, row) => acc + (Number(pick(row)) || 0), 0);
  const target = String(deviceId || '').trim();
  const device = target ? (stats?.devices || []).find((d) => d.deviceId === target) : null;
  const sessions = (device || stats)?.periods?.allTime?.sessions || {};
  let sessionCount = 0;
  let sessionTokens = 0;
  for (const s of Object.values(sessions)) {
    sessionCount += 1;
    sessionTokens += Number((s as any)?.totalTokens) || 0;
  }
  return [
    sum(history?.daily, (row) => row.tokens) + sum(history?.dailyTotals, (row) => row.tokens),
    sum(history?.daily, (row) => row.cost) + sum(history?.dailyTotals, (row) => row.cost),
    history?.deviceHistories?.length || 0,
    sessionCount,
    sessionTokens,
    sum(Object.values(values || {}), (row) => row?.multiple),
  ];
}

function sameRecapMap(a: Record<string, number> | undefined, b: Record<string, number> | undefined): boolean {
  const ak = Object.keys(a || {});
  const bk = Object.keys(b || {});
  if (ak.length !== bk.length) return false;
  return ak.every((k) => (a || {})[k] === (b || {})[k]);
}

/**
 * Matches upstream `recap/view.js` `sameField()` (#2298): opening particle assembly
 * only depends on daily history, not sessions. Reusing the particle field keeps the
 * opening animation intact when live sessions arrive mid-opening.
 */
function sameRecapField(a: any, b: any): boolean {
  if (!a?.hasData || !b?.hasData) return false;
  if (
    a.rangeId !== b.rangeId ||
    a.isYear !== b.isYear ||
    a.startDate !== b.startDate ||
    a.endDate !== b.endDate ||
    a.totalTokens !== b.totalTokens ||
    (a.days?.length || 0) !== (b.days?.length || 0)
  ) {
    return false;
  }
  for (let i = 0; i < a.days.length; i += 1) {
    const x = a.days[i];
    const y = b.days[i];
    if (
      x.date !== y.date ||
      x.tokens !== y.tokens ||
      x.read !== y.read ||
      x.write !== y.write ||
      x.output !== y.output ||
      x.unclassified !== y.unclassified ||
      !sameRecapMap(x.clients, y.clients) ||
      !sameRecapMap(x.models, y.models)
    ) {
      return false;
    }
  }
  return true;
}

function weightsOutgrown(next: number[], prev: number[] | null): boolean {
  if (!prev || next.length !== prev.length) return true;
  return next.some((v, i) => {
    const p = prev[i];
    if (v === p) return false;
    if (i === 2) return true; // device count change
    return Math.abs(v - p) > 0.05 * Math.max(Math.abs(v), Math.abs(p), 1);
  });
}

/**
 * Mobile portrait camera framing adapter.
 * Upstream `formations.js` targets desktop narrow panes (aspect ~0.85); tall smartphones
 * (9:18 – 9:21, aspect ~0.44–0.56) need higher vertical framing so 3D sculptures stay crisp
 * above the bottom caption & finale sheet without modifying upstream-synced `src/shared/recap/*.js`.
 */
function adaptShapeForMobile(
  chapter: string,
  beat: number,
  beatsCount: number,
  shape: any,
  env: { aspect: number; width: number; height: number; revealed: boolean; hasPeakList: boolean },
): any {
  if (!shape || typeof shape.camera !== 'function' || env.aspect >= 0.85) return shape;
  const tall = env.aspect < 0.65;
  const origCamera = shape.camera;
  const isFinalBeat = beat >= beatsCount - 1;

  let shiftYTarget: number | null = null;
  let shiftXClamp: [number, number] | null = null;
  let distScale = 1;

  if (chapter === 'open') {
    shiftYTarget = tall ? 0.31 : 0.28;
  } else if (chapter === 'year' && !isFinalBeat) {
    // Avenue flythrough: lift slightly so towers shine cleanly above the giant running counter.
    shiftYTarget = tall ? 0.16 : 0.10;
  } else if (chapter === 'year' && isFinalBeat) {
    // 3D calendar skyline: lift into upper 55% so front edge + month ticks clear the multi-line summary.
    shiftYTarget = tall ? 0.24 : 0.16;
    distScale = tall ? 0.98 : 1;
  } else if (chapter === 'agent') {
    shiftYTarget = tall ? 0.20 : 0.15;
  } else if (chapter === 'tools') {
    shiftYTarget = tall ? 0.28 : 0.25;
  } else if (chapter === 'models') {
    shiftYTarget = tall ? 0.26 : 0.20;
  } else if (chapter === 'clock') {
    // Keep 24h dial + glowing hand well above the touch hour slider & Reveal button.
    shiftYTarget = !env.revealed ? (tall ? 0.35 : 0.31) : (tall ? 0.30 : 0.28);
    distScale = !env.revealed && tall ? 1.05 : 1;
  } else if (chapter === 'peak') {
    shiftYTarget = env.hasPeakList ? (tall ? 0.35 : 0.32) : (tall ? 0.30 : 0.28);
    distScale = env.hasPeakList && tall ? 1.06 : 1;
  } else if (chapter === 'projects') {
    shiftYTarget = tall ? 0.32 : 0.28;
  } else if (chapter === 'value') {
    shiftYTarget = tall ? 0.31 : 0.28;
    shiftXClamp = [-0.36, 0.04];
  } else if (chapter === 'finale' && isFinalBeat) {
    // Lift Solar Eclipse Corona into upper ~42% so the Finale bottom sheet never overlaps it.
    shiftYTarget = tall ? 0.39 : 0.33;
    distScale = tall ? 1.12 : 1.05;
  } else if (chapter === 'finale' && !isFinalBeat) {
    // Early limb / eclipse tally beats stay centered slightly above the bottom bar.
    shiftYTarget = 0.08;
  }

  if (shiftYTarget === null && shiftXClamp === null && distScale === 1) return shape;

  return {
    ...shape,
    camera: (t: number, rush?: number) => {
      const cam = origCamera(t, rush);
      if (!cam) return cam;
      let [sx, sy] = Array.isArray(cam.shift) ? cam.shift : [0, 0];
      if (shiftYTarget !== null) sy = Math.max(sy, shiftYTarget);
      if (shiftXClamp !== null) sx = clamp(sx, shiftXClamp[0], shiftXClamp[1]);
      let eye = cam.eye;
      if (distScale !== 1 && Array.isArray(cam.eye) && Array.isArray(cam.look)) {
        eye = [
          cam.look[0] + (cam.eye[0] - cam.look[0]) * distScale,
          cam.look[1] + (cam.eye[1] - cam.look[1]) * distScale,
          cam.look[2] + (cam.eye[2] - cam.look[2]) * distScale,
        ];
      }
      return { ...cam, eye, shift: [sx, sy] };
    },
  };
}

export const RecapView: React.FC<RecapViewProps> = ({
  stats,
  subscriptions,
  recap,
  deviceId,
  connectionUrl,
  foreground,
  resolvedTheme,
  autoPlayFromStart = false,
  onConsumeAutoPlay,
  onBack,
  onQueryHistory,
  onCancelHistory,
  onSaveRecapPrefs,
  onExportCard,
}) => {
  const [rangeId, setRangeId] = useState('');
  const [chapterIndex, setChapterIndex] = useState(0);
  const [beat, setBeat] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [hideNames, setHideNames] = useState(false);
  const [revealedChapters, setRevealedChapters] = useState<string[]>([]);
  const [guess, setGuess] = useState<number | null>(null);
  const [cardRatio, setCardRatio] = useState<CardRatio>('4:5');
  const [cardLight, setCardLight] = useState<boolean | null>(null);
  const [cardCost, setCardCost] = useState(true);
  const [cardPreviewOpen, setCardPreviewOpen] = useState(false);
  const [cardModalDataUrl, setCardModalDataUrl] = useState('');
  const [held, setHeld] = useState(false);
  const [waitSec, setWaitSec] = useState(0);
  const [themeLight, setThemeLight] = useState(false);
  const [viewportTick, setViewportTick] = useState(0);
  const reducedMotion = usePrefersReducedMotion();

  const rootRef = useRef<HTMLDivElement>(null);
  const canvasHostRef = useRef<HTMLDivElement>(null);
  const marksRef = useRef<HTMLDivElement>(null);
  const coreRef = useRef<HTMLDivElement>(null);
  const handRef = useRef<HTMLDivElement>(null);
  const captionRef = useRef<HTMLDivElement>(null);
  const probeRef = useRef<HTMLElement>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const liveTitleRef = useRef<HTMLHeadingElement>(null);
  const liveCostRef = useRef<HTMLParagraphElement>(null);
  const liveNoteRef = useRef<HTMLParagraphElement>(null);

  const stageRef = useRef<any>(null);
  const penRef = useRef<CanvasRenderingContext2D | null>(null);
  const previewTimerRef = useRef<number | null>(null);
  const tickerRef = useRef<number | null>(null);
  const foregroundRef = useRef(foreground);
  foregroundRef.current = foreground;

  // Mutable animation-loop refs kept in sync with React state so 60fps frames never re-render React.
  const animRef = useRef<{
    snap: any;
    field: any;
    fmt: any;
    shape: any;
    palette: { ink: number[]; accent: number[]; tools: number[][] } | null;
    glyph: Float32Array | null;
    chapter: string;
    chapterIndex: number;
    beat: number;
    beatsCount: number;
    revealed: boolean;
    guess: number | null;
    playing: boolean;
    dwell: number;
    lastTime: number;
    lastView: any;
    pins: any[];
    copyBox: { left: number; top: number; right: number; bottom: number } | null;
    dialAt: { x: number; y: number; r: number } | null;
    coreTotalNode: HTMLElement | null;
    coreHourNode: HTMLElement | null;
    dayNode: HTMLDivElement | null;
    pointerAt: { x: number; y: number } | null;
    light: boolean;
    live: boolean;
    still: boolean;
    frameCount: number;
  }>({
    snap: null,
    field: null,
    fmt: null,
    shape: null,
    palette: null,
    glyph: null,
    chapter: 'open',
    chapterIndex: 0,
    beat: 0,
    beatsCount: 1,
    revealed: false,
    guess: null,
    playing: false,
    dwell: 0,
    lastTime: 0,
    lastView: null,
    pins: [],
    copyBox: null,
    dialAt: null,
    coreTotalNode: null,
    coreHourNode: null,
    dayNode: null,
    pointerAt: null,
    light: false,
    live: false,
    still: false,
    frameCount: 0,
  });

  // Fetch full `/api/history` on mount or when stats.historyRevision advances.
  const wantedRevision = stats?.historyRevision || '';
  useEffect(() => {
    if (!foreground) {
      onCancelHistory();
      return;
    }
    const alreadyCurrent =
      Boolean(recap.history) && (!wantedRevision || recap.historyRevision === wantedRevision);
    if (!alreadyCurrent && !recap.loading && !recap.error) {
      onQueryHistory();
    }
  }, [
    foreground,
    wantedRevision,
    recap.history,
    recap.historyRevision,
    recap.loading,
    recap.error,
    onQueryHistory,
    onCancelHistory,
  ]);

  useEffect(() => {
    return () => {
      onCancelHistory();
    };
  }, [onCancelHistory]);

  // Persist lifetime concurrency / longest-run year notes whenever full history arrives.
  const notedRevisionRef = useRef('');
  useEffect(() => {
    const model = window.TokenMonitorRecapModel;
    if (!recap.history || !model?.noteYear) return;
    const sig = `${connectionUrl}:${recap.historyRevision || 'loaded'}`;
    if (notedRevisionRef.current === sig) return;
    notedRevisionRef.current = sig;
    const nextPrefs = mergeRecapYearNotes(recap.prefs, recap.history, connectionUrl, model.noteYear);
    if (nextPrefs !== recap.prefs) {
      onSaveRecapPrefs(nextPrefs);
    }
  }, [recap.history, recap.historyRevision, recap.prefs, connectionUrl, onSaveRecapPrefs]);

  // Effective history: full `/api/history` scoped to device, or graceful `historyPreview` fallback on older Hubs.
  const { effectiveHistory, usingPreviewFallback } = useMemo(() => {
    if (recap.history) {
      return {
        effectiveHistory: selectScopedRecapHistory(recap.history, deviceId),
        usingPreviewFallback: false,
      };
    }
    if (recap.error && !deviceId && stats?.historyPreview?.daily?.length) {
      return {
        effectiveHistory: {
          daily: stats.historyPreview.daily.map((row) => ({
            date: row.date,
            tokens: row.tokens,
            cost: row.cost ?? 0,
          })),
          summary: stats.historyPreview.summary,
        } as RecapHistoryPayload,
        usingPreviewFallback: true,
      };
    }
    return { effectiveHistory: null, usingPreviewFallback: false };
  }, [recap.history, recap.error, deviceId, stats?.historyPreview]);

  const todayKey = localTodayKey();

  const deviceNames = useMemo(() => {
    const names: Record<string, string> = {};
    for (const dev of stats?.devices || []) {
      const id = String(dev?.deviceId || '').trim();
      const name = String(dev?.hostname || id).trim();
      if (id && name) names[id] = name;
    }
    return names;
  }, [stats?.devices]);

  const yearValues = useMemo(
    () =>
      computeRecapYearValues(
        subscriptions?.subscriptions,
        effectiveHistory,
        stats,
        todayKey,
        deviceId,
      ),
    [subscriptions?.subscriptions, effectiveHistory, stats, todayKey, deviceId],
  );

  const scopeNotesKey = recapNotesScopeKey(connectionUrl, deviceId || 'all');
  const yearNotes = recap.prefs.yearNotes[scopeNotesKey];

  // Stabilized snapshot & particle field: ignores routine 5-second `/api/stats` heartbeats
  // unless history, scope, range, yearNotes, or data weight meaningfully changes (>5%).
  const stableDataRef = useRef<{
    scopeSig: string;
    weight: number[] | null;
    snap: any;
    field: any;
    fmt: any;
  }>({
    scopeSig: '',
    weight: null,
    snap: null,
    field: null,
    fmt: null,
  });

  const { snap, field, fmt } = useMemo(() => {
    const model = window.TokenMonitorRecapModel;
    const formations = window.TokenMonitorRecapFormations;
    const story = window.TokenMonitorRecapStory;
    if (!model || !formations || !story || !effectiveHistory) {
      stableDataRef.current = { scopeSig: '', weight: null, snap: null, field: null, fmt: null };
      return { snap: null, field: null, fmt: null };
    }
    const notesSig = yearNotes ? JSON.stringify(yearNotes) : '';
    const scopeSig = `${connectionUrl}|${deviceId}|${rangeId}|${todayKey}|${recap.historyRevision}|${usingPreviewFallback ? 'preview' : 'full'}|${notesSig}`;
    const nextWeight = weighRecapData(effectiveHistory, stats, deviceId, yearValues);
    const prev = stableDataRef.current;
    if (prev.snap && prev.scopeSig === scopeSig && !weightsOutgrown(nextWeight, prev.weight)) {
      return { snap: prev.snap, field: prev.field, fmt: prev.fmt };
    }

    const sessions = buildRecapSessions(stats, deviceId, MonitorModel);
    const builtSnap = model.buildRecapSnapshot(effectiveHistory, {
      todayKey,
      rangeId,
      sessions,
      deviceNames,
      values: yearValues,
      yearNotes,
      clientLabel: (id: string) => MonitorModel.clientLabel(id),
    });
    const builtFmt = story.createFormat({
      locale: 'zh-CN',
      formatTokens: (v: number) => MonitorModel.compact(v),
      formatDuration: formatRecapDuration,
      formatMoney: formatRecapCost,
      formatMoneyInFull: formatRecapCostInFull,
      clientLabel: (id: string) => MonitorModel.clientLabel(id),
    });
    // Mobile-tuned particle budget: 42k on smartphones gives identical visual density
    // at >2x faster chapter transitions and lower mobile GPU fill-rate & memory pressure.
    // Reuse the existing particle field when daily history is unchanged (#2298) so
    // arriving sessions never tear down or restart the opening particle assembly.
    const minDim = typeof window !== 'undefined' ? Math.min(window.innerWidth || 400, window.innerHeight || 800) : 400;
    const particleBudget = minDim < 520 ? 42_000 : 68_000;
    const keepField = Boolean(prev.field && sameRecapField(prev.snap, builtSnap));
    const builtField = builtSnap?.hasData
      ? keepField
        ? prev.field
        : formations.dealParticles(builtSnap, particleBudget)
      : null;
    stableDataRef.current = {
      scopeSig,
      weight: nextWeight,
      snap: builtSnap,
      field: builtField,
      fmt: builtFmt,
    };
    return { snap: builtSnap, field: builtField, fmt: builtFmt };
  }, [
    effectiveHistory,
    stats,
    deviceId,
    connectionUrl,
    recap.historyRevision,
    usingPreviewFallback,
    todayKey,
    rangeId,
    deviceNames,
    yearValues,
    yearNotes,
  ]);

  // Reset chapter index safely when range changes.
  useEffect(() => {
    if (!snap?.hasData) return;
    setChapterIndex((prev) => (prev < snap.chapterIds.length ? prev : 0));
  }, [snap?.rangeId, snap?.chapterIds?.length, snap?.hasData]);

  // If opened from year-end invite banner, start auto-playing from chapter 0.
  useEffect(() => {
    if (!autoPlayFromStart || !snap?.hasData) return;
    setRangeId('');
    setChapterIndex(0);
    setBeat(0);
    setRevealedChapters([]);
    setGuess(null);
    setHeld(false);
    setPlaying(true);
    onConsumeAutoPlay?.();
  }, [autoPlayFromStart, snap?.hasData, onConsumeAutoPlay]);

  const chapter = snap?.hasData ? snap.chapterIds[chapterIndex] || 'open' : 'open';
  const formationsApi = window.TokenMonitorRecapFormations;
  const beatsList = useMemo(() => {
    if (!formationsApi || !snap?.hasData) return [];
    return formationsApi.beatsOf(chapter, snap);
  }, [formationsApi, chapter, snap]);
  const beatsCount = Math.max(1, beatsList.length);
  const isRevealed = revealedChapters.includes(chapter);
  const isEarlyBeat = beat < beatsCount - 1;
  const isLiveCount = chapter === 'year' && isEarlyBeat;
  const isFinaleAlone = chapter === 'finale' && isEarlyBeat;

  const namesApi = useMemo(
    () => ({
      project: (name: string, i: number) =>
        hideNames ? tRecap('dashboard.recap.maskedProject', { letter: String.fromCharCode(65 + i) }) : name,
      session: (title: string, i: number) =>
        hideNames
          ? tRecap('dashboard.recap.maskedSession', { letter: String.fromCharCode(65 + i) })
          : title || tRecap('dashboard.recap.untitledSession'),
      device: (name: string) =>
        hideNames ? tRecap('dashboard.recap.maskedDevice', { letter: 'A' }) : name,
    }),
    [hideNames],
  );

  const told = useMemo(() => {
    const story = window.TokenMonitorRecapStory;
    if (!story || !snap?.hasData || !field || !fmt) return null;
    return story.tell(chapter, {
      t: tRecap,
      fmt,
      snap,
      field,
      revealed: isRevealed,
      guess,
      names: namesApi,
    });
  }, [snap, field, fmt, chapter, isRevealed, guess, namesApi]);

  const toldRef = useRef<any>(null);
  toldRef.current = told;
  const namesApiRef = useRef(namesApi);
  namesApiRef.current = namesApi;
  const heldRef = useRef(held);
  heldRef.current = held;

  const goChapter = useCallback((nextIdx: number) => {
    const curSnap = animRef.current.snap;
    const formations = window.TokenMonitorRecapFormations;
    if (!curSnap?.hasData) return;
    const clamped = clamp(nextIdx, 0, curSnap.chapterIds.length - 1);
    if (clamped === animRef.current.chapterIndex) return;
    const nextChapter = curSnap.chapterIds[clamped];
    if (clamped === curSnap.chapterIds.length - 1) setPlaying(false);
    if (nextChapter === 'output') {
      setRevealedChapters((prev) => prev.filter((id) => id !== 'output'));
    }
    setCardPreviewOpen(false);
    setHeld(false);
    setBeat(prefersReducedMotion() ? Math.max(0, (formations?.beatsOf(nextChapter, curSnap)?.length || 1) - 1) : 0);
    setChapterIndex(clamped);
  }, []);

  const revealChapter = useCallback(() => {
    const ch = animRef.current.chapter;
    setHeld(false);
    setRevealedChapters((prev) => (prev.includes(ch) ? prev : [...prev, ch]));
  }, []);

  const advance = useCallback(() => {
    const cur = animRef.current;
    if (!cur.snap?.hasData) return;
    if (cur.chapter === 'clock' && !cur.revealed) {
      revealChapter();
    } else if (cur.beat < cur.beatsCount - 1) {
      setHeld(false);
      setBeat(cur.beatsCount - 1);
    } else {
      goChapter(cur.chapterIndex + 1);
    }
  }, [revealChapter, goChapter]);

  const togglePlay = useCallback(
    (nextOn: boolean) => {
      if (!snap?.hasData) return;
      if (nextOn && chapterIndex === snap.chapterIds.length - 1) {
        setCardPreviewOpen(false);
        setRevealedChapters([]);
        setGuess(null);
        setHeld(false);
        setBeat(0);
        setChapterIndex(0);
      }
      setPlaying(nextOn);
      animRef.current.dwell = 0;
      stageRef.current?.wake?.();
    },
    [snap, chapterIndex],
  );

  // Sync mutable refs used by the 60fps animation callback.
  useEffect(() => {
    const cur = animRef.current;
    cur.snap = snap;
    cur.field = field;
    cur.fmt = fmt;
    cur.chapter = chapter;
    cur.chapterIndex = chapterIndex;
    cur.beat = beat;
    cur.beatsCount = beatsCount;
    cur.revealed = isRevealed;
    cur.guess = guess;
    cur.playing = playing;
    cur.live = isLiveCount;
    cur.still = reducedMotion;
  }, [snap, field, fmt, chapter, chapterIndex, beat, beatsCount, isRevealed, guess, playing, isLiveCount, reducedMotion]);

  // React immediately if the OS reduced-motion preference changes while Recap is open.
  useEffect(() => {
    animRef.current.still = reducedMotion;
    if (reducedMotion && beatsCount > 1 && beat < beatsCount - 1) {
      setBeat(beatsCount - 1);
    }
    stageRef.current?.wake?.();
  }, [reducedMotion, beatsCount, beat]);

  // Measure quiet caption bounding box so particles dim cleanly behind copy.
  const measureCopyBox = useCallback(() => {
    const caption = captionRef.current;
    const root = rootRef.current;
    const stage = stageRef.current;
    if (!root || !stage) return;
    if (!caption) {
      animRef.current.copyBox = null;
      stage.setQuiet(null);
      return;
    }
    const rootRect = root.getBoundingClientRect();
    let box: { left: number; top: number; right: number; bottom: number } | null = null;
    const range = document.createRange();
    const flowRoot =
      caption.firstElementChild?.classList.contains('tm-recap-caption-flow')
        ? caption.firstElementChild
        : caption;
    for (const node of Array.from(flowRoot.children)) {
      range.selectNodeContents(node);
      const r = range.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      const left = r.left - rootRect.left;
      const top = r.top - rootRect.top;
      const right = r.right - rootRect.left;
      const bottom = r.bottom - rootRect.top;
      box = box
        ? {
            left: Math.min(box.left, left),
            top: Math.min(box.top, top),
            right: Math.max(box.right, right),
            bottom: Math.max(box.bottom, bottom),
          }
        : { left, top, right, bottom };
    }
    animRef.current.copyBox = box;
    stage.setQuiet(box);
  }, []);

  // Keep quiet copy box synced whenever caption resizes (e.g. font/beat/finale changes).
  useEffect(() => {
    const caption = captionRef.current;
    if (!caption || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => measureCopyBox());
    ro.observe(caption);
    return () => ro.disconnect();
  }, [measureCopyBox, chapter, beat, isRevealed, isFinaleAlone]);

  // Build pinned marks DOM directly (compact on narrow portrait phones).
  const rebuildMarksDom = useCallback((shape: any, labels: Record<string, any>) => {
    const marks = marksRef.current;
    const root = rootRef.current;
    const cur = animRef.current;
    if (!marks) return;
    marks.replaceChildren();
    cur.pins = [];
    cur.dayNode = null;
    if (!shape || !cur.fmt || !cur.palette) return;
    const narrowPhone = (root?.clientWidth || window.innerWidth || 400) < 480;
    for (const anchor of shape.anchors || []) {
      const label = labels?.[anchor.id];
      if (!label) continue;
      const node = document.createElement('div');
      node.className = `recap-mark${label.strong ? ' is-strong' : ''}`;
      node.setAttribute('role', 'listitem');
      node.dataset.side = anchor.side;
      const text = document.createElement('div');
      text.className = 'recap-mark-text';
      if (label.name) {
        const span = document.createElement('span');
        span.className = 'recap-mark-name';
        span.textContent = label.name;
        text.append(span);
      }
      const val = document.createElement('span');
      val.className = 'recap-mark-value';
      val.textContent = label.value;
      text.append(val);
      // On narrow phones keep right-side tool rows compact so the tool river stays wide.
      const omitExtraCost = narrowPhone && anchor.side === 'right' && !label.strong;
      if (label.cost && !omitExtraCost) {
        const cSpan = document.createElement('span');
        cSpan.className = 'recap-mark-value';
        cSpan.textContent = label.cost;
        text.append(cSpan);
      }
      const line = document.createElement('i');
      line.className = 'recap-mark-line';
      node.append(line, text);
      marks.append(node);
      if (label.tool !== undefined && cur.palette.tools[label.tool]) {
        text.style.setProperty(
          '--mark',
          `rgb(${cur.palette.tools[label.tool].map((v) => Math.round(v * 255)).join(' ')})`,
        );
        text.classList.add('has-dot');
      }
      cur.pins.push({
        node,
        text,
        line,
        at: anchor.at,
        to: anchor.to,
        side: anchor.side,
        main: Boolean(label.strong) && !cur.pins.some((p) => p.main),
        after: anchor.after || 0,
        w: text.offsetWidth,
        h: text.offsetHeight,
        rise: 0,
      });
    }
    for (const tick of shape.ticks || []) {
      const node = document.createElement('span');
      node.className = 'recap-tick';
      node.textContent = tick.month
        ? cur.fmt.shortMonth(tick.month)
        : tick.day
          ? cur.fmt.day(tick.day)
          : String(tick.hour).padStart(2, '0');
      node.setAttribute('aria-hidden', 'true');
      marks.append(node);
      cur.pins.push({
        node,
        tick: true,
        at: tick.at,
        after: tick.after || 0,
        w: node.offsetWidth,
        h: node.offsetHeight,
      });
    }
  }, []);

  // Build central core DOM for Clock dial & Finale eclipse.
  const rebuildCoreDom = useCallback(() => {
    const core = coreRef.current;
    const hand = handRef.current;
    const root = rootRef.current;
    const cur = animRef.current;
    if (!core || !hand || !root || !cur.snap?.hasData || !cur.fmt) return;
    const ch = cur.chapter;
    const total = cur.fmt.tokens(cur.snap.totalTokens);
    const spent = cur.snap.cost ? cur.fmt.money(cur.snap.cost.total) : '';
    const sameFinale = ch === 'finale' && cur.coreTotalNode && core.dataset.key === `${total} ${spent}`;
    if (sameFinale) return;
    if (core.dataset.of !== ch) core.classList.remove('is-on', 'is-lit');
    core.dataset.of = ch;
    core.replaceChildren();
    core.dataset.key = ch === 'finale' ? `${total} ${spent}` : '';
    cur.coreTotalNode = null;
    cur.coreHourNode = null;
    hand.classList.toggle('is-off', ch !== 'clock' || cur.revealed);
    core.classList.toggle('is-off', ch !== 'clock' && ch !== 'finale');

    if (ch === 'clock') {
      const strong = document.createElement('strong');
      strong.textContent = cur.fmt.hour(cur.revealed ? cur.snap.clock.peakHour : cur.guess ?? 12);
      core.append(strong);
      cur.coreHourNode = strong;
    } else if (ch === 'finale') {
      const strong = document.createElement('strong');
      strong.textContent = total;
      if (!penRef.current) {
        penRef.current = document.createElement('canvas').getContext('2d');
      }
      const pen = penRef.current;
      if (pen) {
        pen.font = `600 100px ${getComputedStyle(root).fontFamily}`;
        const measured = Math.max(1, pen.measureText(total).width);
        strong.style.setProperty('--size', Math.min(0.56, 140 / measured).toFixed(3));
      } else {
        strong.style.setProperty('--size', '0.5');
      }
      const unit = document.createElement('span');
      unit.textContent = tRecap('dashboard.recap.stat.tokens');
      if (spent) {
        const costNode = document.createElement('span');
        costNode.className = 'recap-core-cost';
        costNode.textContent = spent;
        core.append(unit, strong, costNode);
      } else {
        core.append(strong, unit);
      }
      cur.coreTotalNode = strong;
    }
  }, []);

  // Create WebGL2 / Canvas2D stage EXACTLY ONCE on mount inside an imperative host container
  // (immune to `engine.js` calling `canvas.replaceWith(fresh)` on 2D fallback and immune to data updates).
  useEffect(() => {
    const host = canvasHostRef.current;
    const stageApi = window.TokenMonitorRecapStage;
    const formations = window.TokenMonitorRecapFormations;
    const story = window.TokenMonitorRecapStory;
    const model = window.TokenMonitorRecapModel;
    if (!host || !stageApi || !formations || !story || !model) return;

    const canvas = document.createElement('canvas');
    canvas.className = 'recap-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    if (!supportsRecapWebGL2()) {
      const origGetContext = canvas.getContext.bind(canvas);
      (canvas as any).getContext = (type: string, opts?: any) =>
        type === 'webgl2' ? null : origGetContext(type as any, opts);
    }
    host.replaceChildren(canvas);

    const placeCore = (view: any) => {
      const cur = animRef.current;
      const core = coreRef.current;
      const hand = handRef.current;
      if (!view || !core || !hand || (cur.chapter !== 'clock' && cur.chapter !== 'finale')) return;
      const c = view.project([0, 0, 0]);
      const rim = view.project([0, cur.chapter === 'clock' ? formations.DIAL : formations.DISC, 0]);
      const r = Math.hypot(rim.x - c.x, rim.y - c.y);
      cur.dialAt = { x: c.x, y: c.y, r };
      core.style.transform = `translate(${c.x.toFixed(1)}px, ${c.y.toFixed(1)}px) translate(-50%, -50%) scale(${(r / CORE_PX).toFixed(4)})`;
      if (cur.chapter === 'finale') {
        const { tally, lit } = cur.shape || {};
        const last = cur.beat >= cur.beatsCount - 1;
        core.classList.toggle('is-on', last || Boolean(tally && view.t > 0.35));
        core.classList.toggle('is-lit', last || Boolean(tally && view.t >= lit));
        if (cur.coreTotalNode && cur.snap && cur.field && cur.fmt) {
          const so = tally ? tally(view.t) : 1;
          const text = cur.fmt.tokens(
            so < 1 ? story.yearSoFar(cur.snap, cur.field, so).tokens : cur.snap.totalTokens,
          );
          if (cur.coreTotalNode.textContent !== text) cur.coreTotalNode.textContent = text;
        }
        return;
      }
      core.classList.toggle('is-on', view.t - view.late > 0.9);
      if (!cur.revealed) {
        hand.style.transform = `translate(${c.x.toFixed(1)}px, ${c.y.toFixed(1)}px) rotate(${(((cur.guess ?? 12) / 24) * 360).toFixed(1)}deg)`;
        hand.style.setProperty('--r', `${r.toFixed(1)}px`);
        hand.classList.toggle('is-on', view.t - view.late > 0.9);
      }
    };

    const placeMarks = (view: any) => {
      const cur = animRef.current;
      const placed: any[] = [];
      const pins = cur.pins || [];
      const copy = cur.copyBox;
      const room = view.t < 2.5 ? 90 : 14;
      for (const pin of pins) {
        const p = view.project(pin.at);
        pin.x = p.x;
        pin.y = p.y;
        pin.on =
          view.t - view.late > pin.after &&
          p.depth > 0.1 &&
          !(
            pin.tick &&
            copy &&
            p.x > copy.left - room &&
            p.x < copy.right + room &&
            p.y > copy.top - room &&
            p.y < copy.bottom + room
          );
        if (pin.to) pin.seat = view.project(pin.to);
      }
      // Stay cleanly below floating topbar (`← 返回` + range switcher).
      const top = 66;
      const meets = (q: any, x: number, y: number, pin: any, slack: number) =>
        x < q.x + q.w + 10 &&
        x + pin.w + 10 > q.x &&
        y < q.y + q.h + 5 + slack &&
        y + pin.h + 5 + slack > q.y;
      const drop = (pin: any) => {
        pin.crowded = view.t > 3;
        pin.on = false;
        pin.node.classList.remove('is-on');
      };
      const seatFor = (pin: any, side: string, x: number, yInit: number) => {
        const slack = pin.crowded ? 14 : 0;
        const down = side === 'bottom';
        let y = yInit;
        for (let pass = 0; pass < 9; pass += 1) {
          if (y < top + slack) return null;
          if (
            copy &&
            x < copy.right + 10 &&
            x + pin.w + 10 > copy.left &&
            y < copy.bottom &&
            y + pin.h + 8 + slack > copy.top
          ) {
            return null;
          }
          const hit = placed.find((q) => meets(q, x, y, pin, slack));
          if (!hit) return y;
          y = down ? hit.y + hit.h + 6 + slack : hit.y - pin.h - 6 - slack;
        }
        return null;
      };
      const order = pins.filter((pin) => !pin.tick).sort((a, b) => b.y - a.y);
      for (const pin of order) {
        const { w, h } = pin;
        const seat = pin.seat || { x: pin.x + 22, y: pin.y };
        const x = clamp(pin.side === 'right' ? seat.x : pin.x - w / 2, 10, view.width - w - 10);
        const away = 18;
        const lead = (x0: number, y0: number, dx: number, dy: number) => {
          pin.line.style.transform = `translate(${x0.toFixed(1)}px, ${y0.toFixed(1)}px) rotate(${Math.atan2(dy, dx).toFixed(4)}rad) scale(${(Math.hypot(dx, dy) / LINE_PX).toFixed(4)}, 1)`;
        };
        const above = pin.y - away - h;
        let side = pin.side;
        let found = seatFor(
          pin,
          side,
          x,
          side === 'bottom' ? pin.y + away : side === 'top' ? above : seat.y - h / 2,
        );
        if (found === null && side === 'bottom') {
          side = 'top';
          found = seatFor(pin, side, x, above);
        }
        if (found === null && !pin.main) {
          drop(pin);
          continue;
        }
        pin.crowded = false;
        let y = found ?? Math.max(side === 'right' ? seat.y - h / 2 : above, top);
        if (found === null) {
          for (const q of placed.filter((other) => meets(other, x, y, pin, 0))) {
            drop(q.pin);
            placed.splice(placed.indexOf(q), 1);
          }
        }
        pin.rise =
          view.t - (pin.placedAt ?? -9) < 0.2 && pin.rise
            ? pin.rise + (y - pin.y - pin.rise) * 0.2
            : y - pin.y;
        pin.placedAt = view.t;
        y = pin.y + pin.rise;
        placed.push({
          pin,
          x,
          y,
          w,
          h,
          on: pin.on ? clamp((view.t - view.late - pin.after) / 0.42) : 0,
        });
        pin.text.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
        if (side === 'right') {
          const dx = x - 8 - pin.x;
          if (dx > 4) {
            lead(pin.x + 4, pin.y, dx, y + h / 2 - pin.y);
          } else {
            lead(0, 0, 0, 0);
          }
        } else {
          const from = side === 'bottom' ? pin.y + 3 : y + h + 2;
          const length = Math.max(0, side === 'bottom' ? y - pin.y - 5 : pin.y - from - 3);
          lead(pin.x, from, 0, length);
          const passed = placed.filter(
            (q) =>
              q.pin !== pin &&
              pin.x > q.x - 5 &&
              pin.x < q.x + q.w + 5 &&
              q.y + q.h > from &&
              q.y < from + length,
          );
          const along = (at: number) => `${(clamp((at - from) / Math.max(1, length)) * 100).toFixed(1)}%`;
          pin.line.style.setProperty(
            '--gap-from',
            passed.length ? along(Math.min(...passed.map((q) => q.y)) - 1) : '100%',
          );
          pin.line.style.setProperty(
            '--gap-to',
            passed.length ? along(Math.max(...passed.map((q) => q.y + q.h)) + 1) : '100%',
          );
        }
        pin.node.classList.toggle('is-on', pin.on);
      }

      // Smart horizontal collision thinning for month/day ticks on narrow phone screens.
      const keptTicks: Array<{ left: number; right: number; top: number; bottom: number }> = [];
      for (const pin of pins) {
        if (!pin.tick) continue;
        const left = pin.x - pin.w / 2;
        const topPx = pin.y - pin.h / 2;
        const right = left + pin.w;
        const bottomPx = topPx + pin.h;
        let showTick = pin.on && left >= 6 && right <= view.width - 6 && topPx >= top;
        if (showTick) {
          const collides = keptTicks.some(
            (t) => left < t.right + 6 && right + 6 > t.left && topPx < t.bottom + 4 && bottomPx + 4 > t.top,
          );
          if (collides) showTick = false;
          else keptTicks.push({ left, right, top: topPx, bottom: bottomPx });
        }
        pin.node.style.transform = `translate(${left.toFixed(1)}px, ${topPx.toFixed(1)}px)`;
        pin.node.classList.toggle('is-on', showTick);
      }
      return placed;
    };

    const placeDay = (view: any) => {
      const cur = animRef.current;
      const towers = cur.shape?.towers;
      if (!towers || !cur.pointerAt || view.t < 1.5 || !cur.snap || !cur.fmt) {
        cur.dayNode?.classList.remove('is-on');
        return;
      }
      let best: { tower: any; head: any } | null = null;
      let near = 20;
      for (const tower of towers) {
        const head = view.project(tower.at);
        const foot = view.project([tower.at[0], 0, tower.at[2]]);
        const dx = Math.abs(cur.pointerAt.x - (head.x + foot.x) / 2);
        const dy = Math.max(0, head.y - cur.pointerAt.y, cur.pointerAt.y - foot.y);
        const d = Math.hypot(dx, dy) + foot.depth * 0.6;
        if (dx < 14 && d < near) {
          near = d;
          best = { tower, head };
        }
      }
      if (!best) {
        cur.dayNode?.classList.remove('is-on');
        return;
      }
      if (!cur.dayNode && marksRef.current) {
        const node = document.createElement('div');
        node.className = 'recap-day';
        node.setAttribute('aria-hidden', 'true');
        const s1 = document.createElement('span');
        s1.className = 'recap-mark-name';
        const s2 = document.createElement('span');
        s2.className = 'recap-mark-value';
        const s3 = document.createElement('span');
        s3.className = 'recap-mark-value';
        node.append(s1, s2, s3);
        marksRef.current.append(node);
        cur.dayNode = node;
      }
      if (!cur.dayNode) return;
      const row = cur.snap.days[best.tower.day];
      cur.dayNode.children[0].textContent = cur.fmt.day(row.date);
      cur.dayNode.children[1].textContent = cur.fmt.tokens(row.tokens);
      cur.dayNode.children[2].textContent =
        cur.snap.cost && row.cost >= model.LEAST_MONEY ? cur.fmt.money(row.cost) : '';
      const clampedX = clamp(best.head.x, 70, view.width - 70);
      cur.dayNode.style.transform = `translate(${clampedX.toFixed(1)}px, ${Math.max(72, best.head.y - 10).toFixed(1)}px) translate(-50%, -100%)`;
      cur.dayNode.classList.add('is-on');
    };

    const clockwork = (dt: number) => {
      const cur = animRef.current;
      const stage = stageRef.current;
      if (!cur.snap?.hasData || !stage) return;
      cur.dwell += dt;
      const lastBeat = cur.beat >= cur.beatsCount - 1;
      if (!lastBeat) {
        if (stage.time - (cur.lastView?.late || 0) >= (cur.shape?.seconds || 5)) {
          setHeld(false);
          setBeat((b) => Math.min(cur.beatsCount - 1, b + 1));
        }
        return;
      }
      if (cur.chapter === 'output' && !cur.revealed && cur.dwell > ASK_SECONDS.output) {
        revealChapter();
        return;
      }
      if (!cur.playing) return;
      if (cur.chapter === 'clock' && !cur.revealed) {
        if (cur.dwell > ASK_SECONDS.clock) revealChapter();
        return;
      }
      const hold = HOLD_SECONDS[cur.chapter];
      if (hold && cur.dwell > hold) {
        goChapter(cur.chapterIndex + 1);
      }
    };

    const stage = stageApi.createStage({
      canvas,
      reduceMotion: prefersReducedMotion,
      busy: () => animRef.current.playing,
      onFrame(view: any) {
        const cur = animRef.current;
        cur.lastView = view;
        cur.frameCount += 1;
        if (rootRef.current) {
          rootRef.current.dataset.frames = String(cur.frameCount);
        }
        if (cur.live && cur.shape?.progress && cur.snap && cur.field && cur.fmt) {
          const p = cur.shape.progress(view.t, cur.shape.seconds);
          const soFar = story.yearSoFar(cur.snap, cur.field, p);
          if (liveTitleRef.current) liveTitleRef.current.textContent = cur.fmt.int(soFar.tokens);
          if (liveCostRef.current && cur.snap.cost) {
            liveCostRef.current.textContent = cur.fmt.moneyInFull(soFar.cost, cur.snap.cost.total);
          }
          if (liveNoteRef.current) liveNoteRef.current.textContent = cur.fmt.day(soFar.date);
        }
        placeCore(view);
        placeDay(view);
        return placeMarks(view);
      },
      onDrawn() {
        const cur = animRef.current;
        const now = performance.now();
        const dt = Math.min(0.1, cur.lastTime ? (now - cur.lastTime) / 1000 : 0);
        cur.lastTime = now;
        if (!cur.playing || !cur.still) clockwork(dt);
      },
    });
    stageRef.current = stage;

    let lastSizeKey = '';
    const resizeStage = () => {
      const root = rootRef.current;
      if (!root) return;
      const rect = root.getBoundingClientRect();
      const w = Math.round(rect.width);
      const h = Math.round(rect.height);
      if (w > 0 && h > 0) {
        const changed = stage.resize(w, h);
        const key = `${w}x${h}`;
        if (changed && lastSizeKey && key !== lastSizeKey) {
          setHeld(true);
          setViewportTick((n) => n + 1);
        }
        lastSizeKey = key;
      }
    };
    resizeStage();
    // Activate immediately on mount so the very first `stage.show()` schedules rAF.
    stage.setActive(foregroundRef.current && !document.hidden);

    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resizeStage) : null;
    if (ro && rootRef.current) ro.observe(rootRef.current);
    window.addEventListener('resize', resizeStage);

    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', resizeStage);
      if (previewTimerRef.current !== null) window.clearTimeout(previewTimerRef.current);
      if (tickerRef.current !== null) window.clearInterval(tickerRef.current);
      stage.setActive(false);
      stage.clear();
      host.replaceChildren();
      stageRef.current = null;
    };
  }, [goChapter, revealChapter]);

  // Keep stage active only while foreground & visible.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const active = foreground && !document.hidden;
    if (active) animRef.current.lastTime = 0;
    stage.setActive(active);
    const onVis = () => {
      const vis = foreground && !document.hidden;
      if (vis) animRef.current.lastTime = 0;
      stage.setActive(vis);
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [foreground]);

  // Reduced-motion playback timer (when no animation frames tick).
  useEffect(() => {
    if (tickerRef.current !== null) {
      window.clearInterval(tickerRef.current);
      tickerRef.current = null;
    }
    if (!playing || !reducedMotion) return;
    tickerRef.current = window.setInterval(() => {
      if (!foreground || document.hidden) return;
      animRef.current.dwell += 0.25;
      const cur = animRef.current;
      if (cur.chapter === 'output' && !cur.revealed && cur.dwell > ASK_SECONDS.output) {
        revealChapter();
        return;
      }
      if (cur.chapter === 'clock' && !cur.revealed && cur.dwell > ASK_SECONDS.clock) {
        revealChapter();
        return;
      }
      const hold = HOLD_SECONDS[cur.chapter];
      if (hold && cur.dwell > hold) goChapter(cur.chapterIndex + 1);
    }, 250);
    return () => {
      if (tickerRef.current !== null) {
        window.clearInterval(tickerRef.current);
        tickerRef.current = null;
      }
    };
  }, [playing, reducedMotion, foreground, goChapter, revealChapter]);

  // Feed particle field, glyph points, and palette whenever snapshot/theme updates.
  // Only re-deal the GPU field when `field` identity actually changes (#2298).
  const dealtFieldRef = useRef<any>(null);
  const dealtRangeRef = useRef<string>('');
  useEffect(() => {
    const stage = stageRef.current;
    const root = rootRef.current;
    const probe = probeRef.current;
    if (!stage || !root || !probe) return;
    const style = getComputedStyle(probe);
    const ink = rgbOf(style.color);
    const light = luma(ink) < 0.5;
    const accent = rgbOf(style.backgroundColor);
    setThemeLight(light);
    animRef.current.light = light;
    animRef.current.palette = {
      ink,
      accent,
      tools: (field?.toolIds || []).map((id: string) => legible(hexRgb(recapVendorColor(id)), light, ink)),
    };
    stage.setLook({ light, ink });
    if (snap?.hasData && field) {
      const nextGlyphKey = snap.isYear ? snap.rangeId : '365';
      if (!animRef.current.glyph || dealtRangeRef.current !== nextGlyphKey) {
        const { fontFamily } = getComputedStyle(root);
        animRef.current.glyph = glyphPoints(nextGlyphKey, fontFamily);
        dealtRangeRef.current = nextGlyphKey;
      }
      if (dealtFieldRef.current !== field) {
        dealtFieldRef.current = field;
        stage.setField(field);
      }
    } else {
      dealtFieldRef.current = null;
      dealtRangeRef.current = '';
      stage.clear();
    }
  }, [snap, field, resolvedTheme]);

  // Show current chapter/beat formation on stage.
  // Deliberately excludes `guess`, `told`, and `namesApi` so sliding the clock or toggling
  // hideNames / card options NEVER restarts particle flight.
  const prevChapterIdxRef = useRef(-1);
  const lastShownKeyRef = useRef('');
  const lastShownFieldRef = useRef<any>(null);
  const lastShownLookRef = useRef('');
  useEffect(() => {
    const stage = stageRef.current;
    const root = rootRef.current;
    const story = window.TokenMonitorRecapStory;
    const cur = animRef.current;
    if (!stage || !root || !story || !snap?.hasData || !field || !fmt || !cur.palette || !beatsList.length) {
      return;
    }
    const shownKey = `${snap.rangeId}|${chapter}|${beat}|${isRevealed ? '1' : '0'}`;
    const lookSig = `${resolvedTheme}|${viewportTick}`;
    // When sessions arrive mid-opening with the same daily field and look,
    // leave the in-flight opening particle assembly completely untouched (#2298).
    if (
      chapter === 'open' &&
      shownKey === lastShownKeyRef.current &&
      lastShownFieldRef.current === field &&
      lastShownLookRef.current === lookSig &&
      cur.shape
    ) {
      return;
    }
    const rect = root.getBoundingClientRect();
    const width = Math.max(1, Math.round(rect.width));
    const height = Math.max(1, Math.round(rect.height));
    stage.resize(width, height);

    const narrowPhone = width < 480;
    const previewLabels = story.tell(chapter, {
      t: tRecap,
      fmt,
      snap,
      field,
      revealed: true,
      guess: null,
      names: namesApiRef.current,
    }).labels;
    if (!penRef.current) {
      penRef.current = document.createElement('canvas').getContext('2d');
    }
    let gutterPx = narrowPhone ? 34 : 44;
    if (penRef.current) {
      penRef.current.font = `600 ${narrowPhone ? 11 : 12}px ${getComputedStyle(root).fontFamily}`;
      const maxLabelPx = Math.max(
        0,
        ...Object.values(previewLabels || {}).map((lbl: any) => {
          const text = narrowPhone && !lbl.strong
            ? `${lbl.name || ''} ${lbl.value || ''}`
            : `${lbl.name || ''} ${lbl.value || ''} ${lbl.cost || ''}`;
          return penRef.current!.measureText(text).width;
        }),
      );
      gutterPx += maxLabelPx;
      if (narrowPhone) gutterPx = Math.min(gutterPx, Math.round(width * 0.36));
    }

    const aspect = width / Math.max(1, height);
    const env = {
      snap,
      palette: cur.palette,
      glyph: cur.glyph,
      width,
      height,
      gutter: gutterPx,
      aspect,
      revealed: isRevealed,
      still: false,
    };

    const beatFn = beatsList[Math.min(beat, beatsList.length - 1)];
    const rawShape = beatFn(field, env);
    const shape = adaptShapeForMobile(chapter, beat, beatsList.length, rawShape, {
      aspect,
      width,
      height,
      revealed: isRevealed,
      hasPeakList: Boolean(chapter === 'peak' && snap.peak?.sessions?.length),
    });
    cur.shape = shape;
    const isRedrawInPlace = shownKey === lastShownKeyRef.current;
    const onward = prevChapterIdxRef.current >= 0 && chapterIndex > prevChapterIdxRef.current;
    const sameChapter = prevChapterIdxRef.current === chapterIndex;
    prevChapterIdxRef.current = chapterIndex;
    lastShownKeyRef.current = shownKey;
    lastShownFieldRef.current = field;
    lastShownLookRef.current = lookSig;

    const isHold = isRedrawInPlace && heldRef.current;
    const aside = chapter === 'finale' && sameChapter && !isHold && !prefersReducedMotion() ? 1.1 : 0;
    const wait = stage.show(shape, isHold, onward) || aside;
    if (!isHold) {
      cur.dwell = -wait;
      setWaitSec(wait);
    }
    rebuildMarksDom(shape, isLiveCount ? {} : toldRef.current?.labels || {});
    rebuildCoreDom();
    const rafId = window.requestAnimationFrame(measureCopyBox);
    // Pre-upload the next beat's GPU buffers on an idle slice to reduce chapter transition stalls (#2293).
    let preloadTimer: number | null = null;
    if (typeof stage.preload === 'function' && !prefersReducedMotion()) {
      const formations = window.TokenMonitorRecapFormations;
      const nextStep =
        beat + 1 < beatsList.length
          ? { id: chapter, beat: beat + 1, revealed: isRevealed }
          : chapterIndex + 1 < snap.chapterIds.length
            ? { id: snap.chapterIds[chapterIndex + 1], beat: 0, revealed: false }
            : null;
      if (nextStep && formations) {
        preloadTimer = window.setTimeout(() => {
          if (animRef.current.field !== field || !stageRef.current) return;
          const nextBeats = formations.beatsOf(nextStep.id, snap);
          const nextMake: any = nextBeats?.[nextStep.beat];
          if (!nextMake) return;
          const nextLayout =
            typeof nextMake.layout === 'function'
              ? nextMake.layout(field, { ...env, revealed: nextStep.revealed })
              : nextMake(field, { ...env, revealed: nextStep.revealed });
          stageRef.current.preload?.(nextLayout);
        }, 120);
      }
    }
    return () => {
      window.cancelAnimationFrame(rafId);
      if (preloadTimer !== null) window.clearTimeout(preloadTimer);
    };
  }, [
    snap,
    field,
    fmt,
    chapter,
    chapterIndex,
    beat,
    beatsList,
    isRevealed,
    resolvedTheme,
    viewportTick,
    isLiveCount,
    rebuildMarksDom,
    rebuildCoreDom,
    measureCopyBox,
  ]);

  // Rebuild labels smoothly in place when `hideNames` changes (without restarting particles).
  useEffect(() => {
    if (!animRef.current.shape || !snap?.hasData || isLiveCount) return;
    rebuildMarksDom(animRef.current.shape, told?.labels || {});
    const rafId = window.requestAnimationFrame(measureCopyBox);
    return () => window.cancelAnimationFrame(rafId);
  }, [hideNames, snap?.hasData, isLiveCount, told?.labels, rebuildMarksDom, measureCopyBox]);

  // Update clock dial text & hand immediately when user drags dial or slides hour guess.
  useEffect(() => {
    if (chapter !== 'clock' || !animRef.current.fmt) return;
    if (animRef.current.coreHourNode) {
      animRef.current.coreHourNode.textContent = animRef.current.fmt.hour(
        isRevealed ? snap?.clock?.peakHour ?? 12 : guess ?? 12,
      );
    }
    if (animRef.current.lastView && handRef.current && !isRevealed && animRef.current.dialAt) {
      const { x, y } = animRef.current.dialAt;
      handRef.current.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${(((guess ?? 12) / 24) * 360).toFixed(1)}deg)`;
    }
  }, [guess, chapter, isRevealed, snap?.clock?.peakHour]);

  // Render Share Card canvas helper (exact upstream TokenMonitorRecapCard.renderCard).
  const makeCardCanvas = useCallback(
    (scale: number): HTMLCanvasElement | null => {
      const cardApi = window.TokenMonitorRecapCard;
      const story = window.TokenMonitorRecapStory;
      const stage = stageRef.current;
      const root = rootRef.current;
      if (!cardApi || !story || !stage || !root || !snap?.hasData || !field || !fmt) return null;
      const light = cardLight ?? themeLight;
      const finaleTold = story.tell('finale', {
        t: tRecap,
        fmt,
        snap,
        field,
        revealed: true,
        guess: null,
        names: namesApi,
      });
      return cardApi.renderCard({
        ratio: cardRatio,
        scale,
        light,
        stage,
        field,
        snap,
        told: finaleTold,
        tools: field.toolIds.map((id: string) => hexRgb(recapVendorColor(id))),
        legible,
        total: fmt.tokens(snap.totalTokens),
        unit: tRecap('dashboard.recap.stat.tokens'),
        cost: snap.cost && cardCost ? fmt.money(snap.cost.total) : '',
        font: getComputedStyle(root).fontFamily,
      });
    },
    [cardLight, themeLight, cardRatio, cardCost, snap, field, fmt, namesApi],
  );

  // Paint scaled share card preview on the finale chapter.
  useEffect(() => {
    if (previewTimerRef.current !== null) {
      window.clearTimeout(previewTimerRef.current);
      previewTimerRef.current = null;
    }
    if (chapter !== 'finale' || isFinaleAlone || !snap?.hasData) return;
    const paint = () => {
      const preview = previewCanvasRef.current;
      if (!preview || !preview.isConnected) return;
      try {
        const made = makeCardCanvas(0.35);
        if (!made) return;
        preview.width = made.width;
        preview.height = made.height;
        preview.getContext('2d')?.drawImage(made, 0, 0);
        preview.classList.add('is-on');
      } catch {
        // Ignore preview error on constrained canvas
      }
    };
    const stageTime = stageRef.current?.time ?? 0;
    const delayMs = reducedMotion ? 0 : stageTime > 1.5 ? 60 : 800;
    previewTimerRef.current = window.setTimeout(paint, delayMs);
    return () => {
      if (previewTimerRef.current !== null) {
        window.clearTimeout(previewTimerRef.current);
        previewTimerRef.current = null;
      }
    };
  }, [chapter, isFinaleAlone, snap, cardRatio, cardLight, cardCost, themeLight, reducedMotion, makeCardCanvas]);

  const handleOpenCardModal = () => {
    try {
      const rendered = makeCardCanvas(0.7);
      if (!rendered) return;
      setCardModalDataUrl(rendered.toDataURL('image/png'));
      setCardPreviewOpen(true);
    } catch {
      // Ignore modal preview failure
    }
  };

  // Keyboard navigation (ArrowLeft / ArrowRight / Space / Escape).
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as Element | null;
      if (target?.closest?.('input, textarea, select')) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        if (cardPreviewOpen) setCardPreviewOpen(false);
        else onBack();
      } else if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        e.preventDefault();
        setPlaying(false);
        advance();
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        setPlaying(false);
        goChapter(chapterIndex - 1);
      } else if (e.key === ' ' && !target?.closest?.('button, a')) {
        e.preventDefault();
        togglePlay(!playing);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [cardPreviewOpen, onBack, advance, goChapter, chapterIndex, togglePlay, playing]);

  // Pointer & touch interactions on stage (tap to advance, drag to orbit 3D particles, dial turning).
  const pressRef = useRef<{
    x: number;
    y: number;
    sx: number;
    sy: number;
    time: number;
    moved: boolean;
    dial: boolean;
  } | null>(null);

  const isOnControl = (target: EventTarget | null) =>
    Boolean(
      (target as Element | null)?.closest?.(
        'button, input, a, label, .tm-recap-topbar, .tm-recap-bar, .recap-list, .recap-clock-slider, .recap-finale-sheet, .tm-recap-modal',
      ),
    );

  const turnDialToPoint = useCallback((x: number, y: number) => {
    const dialAt = animRef.current.dialAt;
    if (!dialAt) return;
    const turnBy = Math.atan2(x - dialAt.x, dialAt.y - y) / (Math.PI * 2);
    const hour = ((Math.round(((turnBy + 1) % 1) * 24) % 24) + 24) % 24;
    setPlaying(false);
    setGuess(hour);
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !animRef.current.shape || isOnControl(e.target)) return;
    const rect = rootRef.current?.getBoundingClientRect();
    const x = e.clientX - (rect?.left || 0);
    const y = e.clientY - (rect?.top || 0);
    const dialAt = animRef.current.dialAt;
    const dial =
      chapter === 'clock' &&
      !isRevealed &&
      Boolean(dialAt && Math.hypot(x - dialAt.x, y - dialAt.y) < dialAt.r * 1.65);
    pressRef.current = { x, y, sx: x, sy: y, time: performance.now(), moved: false, dial };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore pointer capture errors
    }
    if (dial) turnDialToPoint(x, y);
    else stageRef.current?.hold?.();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = rootRef.current?.getBoundingClientRect();
    const x = e.clientX - (rect?.left || 0);
    const y = e.clientY - (rect?.top || 0);
    animRef.current.pointerAt = isOnControl(e.target) ? null : { x, y };
    stageRef.current?.point?.(x, y);
    const press = pressRef.current;
    if (!press) return;
    const now = performance.now();
    if (press.dial) {
      turnDialToPoint(x, y);
    } else {
      if (Math.hypot(x - press.sx, y - press.sy) > 8) press.moved = true;
      if (press.moved) {
        stageRef.current?.drag?.(x - press.x, y - press.y, (now - press.time) / 1000);
      }
    }
    press.x = x;
    press.y = y;
    press.time = now;
  };

  const releasePointer = () => {
    const press = pressRef.current;
    if (press && !press.dial) stageRef.current?.release?.();
    pressRef.current = null;
  };

  const handlePointerUp = () => {
    const press = pressRef.current;
    const isTap = Boolean(press && !press.dial && !press.moved);
    releasePointer();
    if (isTap) {
      setPlaying(false);
      advance();
    }
  };

  const handleExport = (mode: 'save' | 'share') => {
    if (!snap?.hasData || recap.cardExport.busy) return;
    try {
      const rendered = makeCardCanvas(1);
      if (!rendered) return;
      const dataUrl = rendered.toDataURL('image/png');
      const filename = `token-monitor-${snap.rangeId}-${cardRatio.replace(':', 'x')}.png`;
      onExportCard(dataUrl, filename, mode);
    } catch {
      // Handled via state
    }
  };

  const showPrivacyToggle =
    Boolean(snap?.hasData) &&
    (NAMED_CHAPTERS.has(chapter) || (chapter === 'year' && (snap?.devices?.length || 0) > 1));
  const atEnd = Boolean(snap?.hasData && chapterIndex === snap.chapterIds.length - 1);
  const currentCardLight = cardLight ?? themeLight;
  const chapterHoldSec = HOLD_SECONDS[chapter] || 6.5;
  const captionAnimKey = `${snap?.rangeId || 'none'}:${chapter}:${isRevealed ? 'r' : 'h'}:${isLiveCount ? 'live' : 'set'}`;

  return (
    <div
      id="recap-stage"
      ref={rootRef}
      data-chapter={chapter}
      data-playing={playing ? 'true' : 'false'}
      className={`tm-recap-root${!snap?.hasData ? ' is-blank' : ''}${isLiveCount ? ' is-live' : ''}${held ? ' is-held' : ''}`}
      style={
        {
          '--wait': `${waitSec}s`,
          '--chapter-hold': `${chapterHoldSec}s`,
        } as React.CSSProperties
      }
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={releasePointer}
      onPointerLeave={() => {
        animRef.current.pointerAt = null;
        stageRef.current?.leave?.();
      }}
    >
      <div className="tm-recap-ambient" aria-hidden="true" />
      <div ref={canvasHostRef} className="recap-canvas-host" aria-hidden="true" />
      <div className="tm-recap-top-scrim" aria-hidden="true" />
      <div className="tm-recap-scrim" aria-hidden="true" />
      <div ref={marksRef} className="recap-marks" role="list" />
      <div
        ref={coreRef}
        className="recap-core is-off"
        style={{ '--r': `${CORE_PX}px` } as React.CSSProperties}
      />
      <div ref={handRef} className="recap-hand is-off" />
      <i ref={probeRef} className="recap-probe" aria-hidden="true" />

      {/* Top floating bar */}
      <div className="tm-recap-topbar">
        <button
          id="recap-back-button"
          type="button"
          onClick={onBack}
          aria-label="返回总览"
          className="tm-recap-pill"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>返回</span>
        </button>

        <div className="tm-recap-topbar-actions">
          {snap?.availableRanges?.length > 1 && (
            <div className="tm-recap-seg" role="group" aria-label={tRecap('dashboard.recap.range')}>
              {snap.availableRanges.map((r: { id: string; kind: string }) => {
                const active = r.id === snap.rangeId;
                return (
                  <button
                    key={r.id}
                    type="button"
                    data-recap-range={r.id}
                    aria-pressed={active}
                    onClick={() => {
                      setRangeId(r.id);
                      setChapterIndex(0);
                      setBeat(0);
                      setRevealedChapters([]);
                      setGuess(null);
                      setHeld(false);
                    }}
                    className={`tm-recap-seg-btn${active ? ' is-active' : ''}`}
                  >
                    {r.kind === 'year' ? r.id : tRecap('dashboard.recap.range.rolling')}
                  </button>
                );
              })}
            </div>
          )}

          {showPrivacyToggle && (
            <button
              id="recap-hide-names"
              type="button"
              aria-pressed={hideNames}
              onClick={() => {
                setHeld(true);
                setHideNames((prev) => !prev);
              }}
              className={`tm-recap-pill${hideNames ? ' is-active' : ''}`}
            >
              {hideNames ? (
                <EyeOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <Eye className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              )}
              <span>{tRecap('dashboard.recap.hideNames')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Loading / Error / Empty overlays */}
      {recap.loading && !effectiveHistory && (
        <div className="tm-recap-empty">
          <div className="tm-recap-empty-halo" aria-hidden="true">
            <Loader2 className="w-6 h-6 text-[var(--tm-accent)] animate-spin" />
          </div>
          <h2 className="recap-title text-lg">正在整理你的年度回顾…</h2>
          <p className="recap-note">正在从 Hub 读取完整年度历史数据</p>
        </div>
      )}

      {!recap.loading && !effectiveHistory && recap.error && (
        <div className="tm-recap-empty">
          <div className="tm-recap-empty-halo" aria-hidden="true">
            <Sparkles className="w-6 h-6 text-[var(--tm-accent)]" />
          </div>
          <h2 className="recap-title text-lg">暂未能加载完整年度历史</h2>
          <p className="recap-note">
            {recap.error === 'unsupported_hub'
              ? '当前 Hub 尚未提供 /api/history 接口，请更新 Hub 后重试。'
              : recap.error === 'unauthorized'
                ? 'Hub 认证失败，请检查连接密钥后重试。'
                : '网络连接不稳定或读取超时，请稍后重试。'}
          </p>
          <div className="recap-actions">
            <button
              type="button"
              onClick={onQueryHistory}
              className="recap-button is-primary"
            >
              <RefreshCw className="w-4 h-4" aria-hidden="true" />
              <span>重试加载</span>
            </button>
          </div>
        </div>
      )}

      {!recap.loading && effectiveHistory && !snap?.hasData && (
        <div className="tm-recap-empty">
          <div className="tm-recap-empty-halo" aria-hidden="true">
            <Sparkles className="w-6 h-6 text-[var(--tm-accent)]" />
          </div>
          <h2 className="recap-title text-lg">{tRecap('dashboard.recap.emptyTitle')}</h2>
          <p className="recap-note">{tRecap('dashboard.recap.emptyBody')}</p>
        </div>
      )}

      {/* Story caption & chapter-specific interactive controls */}
      {snap?.hasData && told && !isFinaleAlone && (
        <div
          ref={captionRef}
          className="tm-recap-caption"
          aria-live={isLiveCount ? 'off' : 'polite'}
        >
          <div key={captionAnimKey} className="tm-recap-caption-flow">
            {usingPreviewFallback && chapter === 'open' && (
              <p className="tm-recap-fallback-pill">
                当前使用近 14 天预览数据（升级 Hub 支持 /api/history 后可查看完整全年）
              </p>
            )}

            <h2
              id="recap-chapter-title"
              ref={liveTitleRef}
              className="recap-title"
            >
              {isLiveCount ? fmt.int(snap.totalTokens) : told.headline}
            </h2>

            {told.cost && (
              <p ref={liveCostRef} className="recap-cost">
                {isLiveCount ? fmt.moneyInFull(snap.cost.total, snap.cost.total) : told.cost}
              </p>
            )}

            <p ref={liveNoteRef} className="recap-note">
              {isLiveCount
                ? ' '
                : (told.notes || []).map((line: string, idx: number) => (
                    <span key={idx}>{line}</span>
                  ))}
            </p>

            {/* Peak day sessions list */}
            {told.list && !isLiveCount && (
              <div className="recap-list">
                <h3>{told.list.title}</h3>
                <ol>
                  {told.list.rows.slice(0, 3).map((row: any, idx: number) => (
                    <li key={idx}>
                      <span
                        className="recap-list-dot"
                        style={{ backgroundColor: recapVendorColor(row.client) }}
                        aria-hidden="true"
                      />
                      <span className="recap-list-name">{row.name}</span>
                      <span className="recap-list-value">{row.value}</span>
                      {row.cost && <span className="recap-list-value">{row.cost}</span>}
                    </li>
                  ))}
                </ol>
              </div>
            )}

            {/* Opening Start button + mobile touch hint */}
            {chapter === 'open' && (
              <div className="recap-actions">
                <button
                  id="recap-start-button"
                  type="button"
                  onClick={() => {
                    setPlaying(true);
                    goChapter(1);
                  }}
                  className="recap-button is-primary"
                >
                  <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                  <span>{tRecap('dashboard.recap.start')}</span>
                </button>
                <span className="tm-recap-gesture-hint">轻点继续 · 拖动旋转粒子</span>
              </div>
            )}

            {/* Clock chapter interactive hour selector & reveal */}
            {chapter === 'clock' && !isRevealed && (
              <>
                <div className="recap-clock-slider">
                  <span className="recap-clock-hour">
                    {fmt.hour(guess ?? 12)}
                  </span>
                  <input
                    id="recap-clock-range"
                    type="range"
                    min={0}
                    max={23}
                    step={1}
                    value={guess ?? 12}
                    aria-label={tRecap('dashboard.recap.clock.hand')}
                    onChange={(e) => {
                      setPlaying(false);
                      setGuess(Number(e.target.value));
                    }}
                  />
                </div>
                <div className="recap-actions">
                  <button
                    id="recap-clock-reveal"
                    type="button"
                    onClick={revealChapter}
                    className="recap-button is-primary"
                  >
                    <span>{tRecap('dashboard.recap.clock.reveal')}</span>
                  </button>
                </div>
              </>
            )}

            {/* Finale personality axes & share card studio */}
            {chapter === 'finale' && (
              <div className="recap-finale-sheet">
                {Array.isArray(told.axes) && told.axes.length > 0 && (
                  <dl className="recap-axes">
                    {told.axes.map((axis: any, idx: number) => (
                      <div key={idx} className="recap-axis">
                        <dt>
                          <span className={axis.leansFirst ? 'is-on' : ''}>{axis.first}</span>
                          <span className={axis.leansFirst ? '' : 'is-on'}>{axis.second}</span>
                        </dt>
                        <i className="recap-axis-line">
                          <b style={{ left: `${(axis.position * 100).toFixed(1)}%` }} />
                        </i>
                        <dd>{axis.basis}</dd>
                      </div>
                    ))}
                  </dl>
                )}

                <div className="recap-export">
                  <button
                    type="button"
                    onClick={handleOpenCardModal}
                    aria-label="放大预览分享卡片"
                    className="recap-preview-trigger"
                  >
                    <canvas
                      ref={previewCanvasRef}
                      data-ratio={cardRatio}
                      className="recap-preview"
                      aria-hidden="true"
                    />
                    <span className="recap-preview-zoom" aria-hidden="true">
                      <Maximize2 className="w-3 h-3" />
                    </span>
                  </button>
                  <div className="recap-export-side">
                    <div className="recap-export-picks">
                      <div className="tm-recap-seg" role="group" aria-label="卡片比例">
                        {RATIOS.map((r) => (
                          <button
                            key={r}
                            type="button"
                            data-card-ratio={r}
                            aria-pressed={cardRatio === r}
                            onClick={() => {
                              setHeld(true);
                              setCardRatio(r);
                            }}
                            className={`tm-recap-seg-btn${cardRatio === r ? ' is-active' : ''}`}
                          >
                            {r}
                          </button>
                        ))}
                      </div>

                      <div className="tm-recap-seg" role="group" aria-label="卡片明暗">
                        {(
                          [
                            ['dark', tRecap('dashboard.recap.card.dark'), false],
                            ['light', tRecap('dashboard.recap.card.light'), true],
                          ] as const
                        ).map(([id, label, isLightVal]) => (
                          <button
                            key={id}
                            type="button"
                            data-card-tone={id}
                            aria-pressed={currentCardLight === isLightVal}
                            onClick={() => {
                              setHeld(true);
                              setCardLight(isLightVal);
                            }}
                            className={`tm-recap-seg-btn${currentCardLight === isLightVal ? ' is-active' : ''}`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>

                      {snap.cost && (
                        <label className="recap-card-cost">
                          <input
                            type="checkbox"
                            checked={cardCost}
                            onChange={(e) => {
                              setHeld(true);
                              setCardCost(e.target.checked);
                            }}
                          />
                          <span>{tRecap('dashboard.recap.card.cost')}</span>
                        </label>
                      )}
                    </div>

                    <div className="recap-actions mt-1">
                      <button
                        id="recap-save-png"
                        type="button"
                        disabled={recap.cardExport.busy}
                        onClick={() => handleExport('save')}
                        className="recap-button is-primary"
                      >
                        <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>{tRecap('dashboard.recap.exportPng')}</span>
                      </button>
                      <button
                        id="recap-share-png"
                        type="button"
                        disabled={recap.cardExport.busy}
                        onClick={() => handleExport('share')}
                        className="recap-button"
                      >
                        <Share2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>{tRecap('dashboard.recap.copyPng')}</span>
                      </button>
                    </div>

                    {recap.cardExport.message && (
                      <p
                        role="status"
                        className={`recap-status${recap.cardExport.ok === false ? ' is-error' : ''}`}
                      >
                        {recap.cardExport.message}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Fullscreen Share Card Preview Modal */}
      {cardPreviewOpen && cardModalDataUrl && (
        <div
          className="tm-recap-modal"
          role="dialog"
          aria-modal="true"
          aria-label="年度回顾卡片预览"
          onClick={() => setCardPreviewOpen(false)}
        >
          <div className="tm-recap-modal-inner" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setCardPreviewOpen(false)}
              aria-label="关闭预览"
              className="tm-recap-modal-close"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
            <img src={cardModalDataUrl} alt="年度回顾分享卡片" className="tm-recap-modal-img" />
            <div className="recap-actions justify-center">
              <button
                type="button"
                disabled={recap.cardExport.busy}
                onClick={() => handleExport('save')}
                className="recap-button is-primary"
              >
                <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{tRecap('dashboard.recap.exportPng')}</span>
              </button>
              <button
                type="button"
                disabled={recap.cardExport.busy}
                onClick={() => handleExport('share')}
                className="recap-button"
              >
                <Share2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{tRecap('dashboard.recap.copyPng')}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bottom progress track & transport controls */}
      {snap?.hasData && (
        <div className="tm-recap-bar">
          <nav className="tm-recap-track" aria-label={tRecap('dashboard.recap.chapters')}>
            {snap.chapterIds.map((id: string, idx: number) => (
              <button
                key={id}
                type="button"
                data-recap-chapter={id}
                aria-label={tRecap(window.TokenMonitorRecapStory?.CHAPTER_NAMES?.[id] || id)}
                aria-current={idx === chapterIndex ? 'step' : undefined}
                onClick={() => {
                  setPlaying(false);
                  if (idx === chapterIndex) {
                    setHeld(false);
                    setBeat(0);
                  } else {
                    goChapter(idx);
                  }
                }}
                className={`tm-recap-stop${idx === chapterIndex ? ' is-on' : ''}${idx < chapterIndex ? ' is-past' : ''}`}
              />
            ))}
          </nav>

          <div className="tm-recap-controls">
            <span className="tm-recap-chapter-badge">
              <span className="tm-recap-chapter-dot" aria-hidden="true" />
              <span>{tRecap(window.TokenMonitorRecapStory?.CHAPTER_NAMES?.[chapter] || chapter)}</span>
              <span className="tm-recap-chapter-count">
                {chapterIndex + 1}/{snap.chapterIds.length}
              </span>
            </span>

            <div className="tm-recap-transport">
              <button
                id="recap-prev-button"
                type="button"
                disabled={chapterIndex === 0}
                aria-label={tRecap('dashboard.recap.prev')}
                onClick={() => {
                  setPlaying(false);
                  goChapter(chapterIndex - 1);
                }}
                className="tm-recap-tool"
              >
                <ChevronLeft className="w-4 h-4" aria-hidden="true" />
              </button>

              <button
                id="recap-play-button"
                type="button"
                aria-label={
                  playing
                    ? tRecap('dashboard.recap.pause')
                    : atEnd
                      ? tRecap('dashboard.recap.replay')
                      : tRecap('dashboard.recap.play')
                }
                onClick={() => togglePlay(!playing)}
                className={`tm-recap-tool is-primary-transport${playing ? ' is-playing' : ''}`}
              >
                {playing ? (
                  <Pause className="w-4 h-4" aria-hidden="true" />
                ) : atEnd ? (
                  <RotateCcw className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                )}
              </button>

              <button
                id="recap-next-button"
                type="button"
                disabled={atEnd && !isEarlyBeat}
                aria-label={tRecap('dashboard.recap.next')}
                onClick={() => {
                  setPlaying(false);
                  advance();
                }}
                className="tm-recap-tool"
              >
                <ChevronRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
