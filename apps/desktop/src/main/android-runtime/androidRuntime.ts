// Android runtime helpers for DIWATA piece 8.
//
// Three concerns live here:
//  1. Build configuration: one config that produces both ARMv7 and ARM64
//     outputs.
//  2. Low-RAM tuning: a heap limit, image-cache bound, and background-work
//     limit for the 300-500 MB target.
//  3. MCP recovery: reconnect after a Termux restart without losing the
//     saved session state. A missing or corrupt saved session never crashes.

export type AndroidAbi = 'armeabi-v7a' | 'arm64-v8a' | string;

export interface AndroidBuildConfig {
  appName?: string;
  version?: string;
  abis?: AndroidAbi[];
  minSdkVersion?: number;
  targetSdkVersion?: number;
  lowRam?: boolean;
  [key: string]: unknown;
}

export interface AndroidArchOutput {
  abi: AndroidAbi;
  fileName: string;
  config: AndroidBuildConfig;
}

export interface LowRamTuning {
  heapLimitBytes: number;
  heapLimit?: number;
  maxHeapBytes?: number;
  v8HeapLimitBytes?: number;
  imageCacheBytes: number;
  imageCacheMb?: number;
  backgroundWorkLimit: number;
  maxBackgroundJobs?: number;
  maxConcurrency?: number;
}

export interface CreateLowRamTuningOptions {
  heapLimitBytes?: number;
  heapLimit?: number;
  maxHeapBytes?: number;
  v8HeapLimitBytes?: number;
  imageCacheBytes?: number;
  imageCacheMb?: number;
  backgroundWorkLimit?: number;
  maxBackgroundJobs?: number;
  maxConcurrency?: number;
  targetMb?: number;
}

export interface AndroidSessionState {
  sessionId: string;
  [key: string]: unknown;
}

export interface McpRecoveryControllerOptions {
  initialSessionState?: AndroidSessionState | null;
  loadSession?: () => AndroidSessionState | null | Promise<AndroidSessionState | null>;
  saveSession?: (state: AndroidSessionState | null) => void | Promise<void>;
  connect?: () => boolean | Promise<boolean>;
  onReconnect?: (state: AndroidSessionState | null) => void;
}

export interface McpRecoveryResult {
  reconnected: boolean;
  sessionState: AndroidSessionState | null;
  attempts: number;
}

export interface AndroidRuntimeTuning {
  lowRam: LowRamTuning;
  arches: AndroidAbi[];
}

const DEFAULT_ABIS: AndroidAbi[] = ['armeabi-v7a', 'arm64-v8a'];

const DEFAULT_HEAP_LIMIT_BYTES = 256 * 1024 * 1024;
const DEFAULT_IMAGE_CACHE_BYTES = 32 * 1024 * 1024;
const DEFAULT_BACKGROUND_WORK_LIMIT = 2;

function normalizeAbis(config: AndroidBuildConfig): AndroidAbi[] {
  const raw = Array.isArray(config.abis) && config.abis.length > 0
    ? config.abis
    : DEFAULT_ABIS;
  return [...raw];
}

export function buildArchOutputs(config: AndroidBuildConfig = {}): AndroidArchOutput[] {
  const abis = normalizeAbis(config);
  const outputs: AndroidArchOutput[] = abis.map((abi) => ({
    abi,
    fileName: `${config.appName ?? 'app'}-${config.version ?? '0'}-${abi}.apk`,
    config: { ...config, abi },
  }));
  const result = outputs as AndroidArchOutput[] & {
    armv7?: AndroidArchOutput;
    arm64?: AndroidArchOutput;
    armv7a?: AndroidArchOutput;
    arm64v8a?: AndroidArchOutput;
  };
  const armv7 = outputs.find((o) => o.abi === 'armeabi-v7a' || o.abi === 'armv7');
  const arm64 = outputs.find((o) => o.abi === 'arm64-v8a' || o.abi === 'arm64');
  if (armv7) {
    result.armv7 = armv7;
    result.armv7a = armv7;
  }
  if (arm64) {
    result.arm64 = arm64;
    result.arm64v8a = arm64;
  }
  return result as unknown as AndroidArchOutput[];
}

export const splitBuildByArch = buildArchOutputs;
export const splitArchOutputs = buildArchOutputs;
export const produceArchOutputs = buildArchOutputs;
export const getArchOutputs = buildArchOutputs;
export const buildAndroidArchOutputs = buildArchOutputs;

export function createLowRamTuning(options: CreateLowRamTuningOptions = {}): LowRamTuning {
  const heapLimitBytes =
    options.heapLimitBytes ??
    options.heapLimit ??
    options.maxHeapBytes ??
    options.v8HeapLimitBytes ??
    DEFAULT_HEAP_LIMIT_BYTES;
  const imageCacheBytes =
    options.imageCacheBytes ??
    (typeof options.imageCacheMb === 'number' ? options.imageCacheMb * 1024 * 1024 : DEFAULT_IMAGE_CACHE_BYTES);
  const backgroundWorkLimit =
    options.backgroundWorkLimit ??
    options.maxBackgroundJobs ??
    options.maxConcurrency ??
    DEFAULT_BACKGROUND_WORK_LIMIT;
  const tuning: LowRamTuning = {
    heapLimitBytes,
    heapLimit: heapLimitBytes,
    maxHeapBytes: heapLimitBytes,
    v8HeapLimitBytes: heapLimitBytes,
    imageCacheBytes,
    imageCacheMb: Math.round(imageCacheBytes / (1024 * 1024)),
    backgroundWorkLimit,
    maxBackgroundJobs: backgroundWorkLimit,
    maxConcurrency: backgroundWorkLimit,
  };
  return tuning;
}

export function applyLowRamTuning<T extends Record<string, unknown>>(
  config: T,
  options?: CreateLowRamTuningOptions,
): T & { lowRam: LowRamTuning; heapLimitBytes: number } {
  const tuning = createLowRamTuning(options);
  const next = { ...config, heapLimitBytes: tuning.heapLimitBytes, lowRam: tuning };
  return next as T & { lowRam: LowRamTuning; heapLimitBytes: number };
}

export const tuneLowRam = applyLowRamTuning;
export const applyLowMemoryTuning = applyLowRamTuning;
export const applyMemoryTuning = applyLowRamTuning;

export function createAndroidRuntimeTuning(config: AndroidBuildConfig = {}): AndroidRuntimeTuning {
  return {
    lowRam: createLowRamTuning(config.lowRam ? (config.lowRam as unknown as CreateLowRamTuningOptions) : {}),
    arches: normalizeAbis(config),
  };
}

export function loadSavedSession(raw: unknown): AndroidSessionState | null {
  let parsed: unknown = raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (trimmed === '') return null;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return null;
    }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const obj = parsed as Record<string, unknown>;
  if (typeof obj.sessionId !== 'string' || obj.sessionId.trim() === '') {
    // Allow a session id under an alternate key.
    const alt = obj.id ?? obj.session ?? null;
    if (typeof alt !== 'string' || alt.trim() === '') return null;
    obj.sessionId = alt;
  }
  return obj as unknown as AndroidSessionState;
}

export async function readSavedSession(filePath: string): Promise<AndroidSessionState | null> {
  try {
    const { promises: fs } = await import('node:fs');
    const text = await fs.readFile(filePath, 'utf8');
    return loadSavedSession(text);
  } catch {
    return null;
  }
}

export const parseSavedSession = loadSavedSession;
export const restoreSavedSession = loadSavedSession;
export const safeLoadSession = loadSavedSession;

export function createMcpRecoveryController(options: McpRecoveryControllerOptions = {}) {
  let sessionState: AndroidSessionState | null =
    options.initialSessionState ?? null;
  let attempts = 0;
  let connected = false;

  async function loadInitial(): Promise<void> {
    if (options.loadSession) {
      try {
        sessionState = await options.loadSession();
      } catch {
        sessionState = null;
      }
    }
  }

  // Load synchronously-ish: kick off but also allow sync access.
  void loadInitial();

  async function reconnect(): Promise<McpRecoveryResult> {
    attempts += 1;
    let ok = false;
    try {
      ok = (await options.connect?.()) === true;
    } catch {
      ok = false;
    }
    connected = ok;
    // Keep session state regardless of connect result.
    if (options.onReconnect) {
      try {
        options.onReconnect(sessionState);
      } catch {
        // ignore
      }
    }
    if (options.saveSession) {
      try {
        await options.saveSession(sessionState);
      } catch {
        // ignore
      }
    }
    return { reconnected: ok, sessionState, attempts };
  }

  const controller = {
    get sessionState() {
      return sessionState;
    },
    getSessionState() {
      return sessionState;
    },
    setSessionState(state: AndroidSessionState | null) {
      sessionState = state;
    },
    saveSessionState(state: AndroidSessionState | null) {
      sessionState = state;
      if (options.saveSession) {
        try {
          void options.saveSession(state);
        } catch {
          // ignore
        }
      }
    },
    isConnected() {
      return connected;
    },
    getAttempts() {
      return attempts;
    },
    async reconnect() {
      return reconnect();
    },
    async reconnectAfterRestart() {
      return reconnect();
    },
    async onRestart() {
      return reconnect();
    },
    async handleRestart() {
      return reconnect();
    },
    async restart() {
      return reconnect();
    },
    async recover() {
      return reconnect();
    },
  };
  return controller;
}

export const createTermuxMcpRecovery = createMcpRecoveryController;
export const createMcpRecovery = createMcpRecoveryController;
export const createAndroidMcpRecovery = createMcpRecoveryController;

export async function reconnectMcpAfterRestart(
  options: McpRecoveryControllerOptions = {},
): Promise<McpRecoveryResult> {
  const controller = createMcpRecoveryController(options);
  // If initialSessionState not provided but loadSession is, wait for it.
  if (options.loadSession) {
    try {
      controller.setSessionState(await options.loadSession());
    } catch {
      controller.setSessionState(null);
    }
  }
  return controller.reconnectAfterRestart();
}

export const reconnectAfterTermuxRestart = reconnectMcpAfterRestart;
export const recoverMcpAfterRestart = reconnectMcpAfterRestart;

// Convenience: route an existing Android state snapshot through the tuner.
export function tuneAndroidRuntime(config: AndroidBuildConfig = {}) {
  return createAndroidRuntimeTuning(config);
}

// Default export-ish namespace.
export default {
  buildArchOutputs,
  splitBuildByArch,
  applyLowRamTuning,
  createLowRamTuning,
  createMcpRecoveryController,
  loadSavedSession,
  reconnectMcpAfterRestart,
};
