// Lightweight structured client telemetry -> /api/logs -> VictoriaLogs ({app="spellkeep"})

export type LogLevel = 'info' | 'warn' | 'error';

export interface TelemetryEvent {
  _msg: string;
  _time: string;
  app: 'spellkeep';
  build: string;
  session: string;
  kind: string;
  level: LogLevel;
  [key: string]: unknown;
}

const APP_BUILD = '2.1.0';
const ENDPOINT = './api/logs';
const FLUSH_INTERVAL_MS = 12_000;
const MAX_BATCH_SIZE = 12;
const MAX_EVENTS_PER_SESSION = 150;
const MAX_BREADCRUMBS = 24;

function createSessionId(): string {
  try {
    const existing = sessionStorage.getItem('spellkeep:session_id');
    if (existing) return existing;
    const rand = Math.random().toString(36).slice(2, 8);
    const id = `sk-${rand}`;
    sessionStorage.setItem('spellkeep:session_id', id);
    return id;
  } catch {
    return `sk-${Math.random().toString(36).slice(2, 8)}`;
  }
}

function isStandalonePwa(): boolean {
  try {
    if (typeof window === 'undefined') return false;
    const nav = window.navigator as Navigator & { standalone?: boolean };
    return (
      Boolean(nav.standalone) ||
      window.matchMedia?.('(display-mode: standalone)').matches ||
      window.matchMedia?.('(display-mode: fullscreen)').matches
    );
  } catch {
    return false;
  }
}

function safeString(val: unknown, maxLen = 400): string {
  if (typeof val === 'string') return val.slice(0, maxLen);
  if (val instanceof Error) return `${val.name}: ${val.message}`.slice(0, maxLen);
  try {
    return JSON.stringify(val).slice(0, maxLen);
  } catch {
    return String(val).slice(0, maxLen);
  }
}

class SessionLogger {
  readonly sessionId: string;
  private queue: TelemetryEvent[] = [];
  private breadcrumbs: string[] = [];
  private sentCount = 0;
  private dedupMap = new Map<string, number>();
  private flushTimer: number | null = null;
  private installed = false;
  private sending = false;

  constructor() {
    this.sessionId = createSessionId();
  }

  install(): void {
    if (this.installed || typeof window === 'undefined') return;
    this.installed = true;

    this.log('session_start', 'Session started', 'info', {
      vw: window.innerWidth,
      vh: window.innerHeight,
      dpr: Number((window.devicePixelRatio || 1).toFixed(2)),
      standalone: isStandalonePwa(),
      ua: (navigator.userAgent || '').slice(0, 180),
      url: window.location.pathname,
    });

    // Global uncaught JS errors
    window.addEventListener('error', (ev) => {
      this.log('window_error', ev.message || 'Uncaught error', 'error', {
        file: ev.filename ? ev.filename.split('/').pop() : '',
        line: ev.lineno,
        col: ev.colno,
        stack: ev.error?.stack ? safeString(ev.error.stack, 500) : '',
        crumbs: this.breadcrumbs.slice(-8).join(' | '),
      }, true);
    });

    // Unhandled Promise rejections
    window.addEventListener('unhandledrejection', (ev) => {
      const reason = ev.reason;
      this.log('unhandled_rejection', safeString(reason, 220), 'error', {
        stack: reason?.stack ? safeString(reason.stack, 500) : '',
        crumbs: this.breadcrumbs.slice(-8).join(' | '),
      }, true);
    });

    // Capture console.error & console.warn (rate-limited, never interferes with normal console)
    const origError = console.error.bind(console);
    const origWarn = console.warn.bind(console);

    console.error = (...args: unknown[]) => {
      origError(...args);
      const msg = args.map((a) => safeString(a, 160)).join(' ');
      if (msg.includes('[Telemetry]')) return;
      this.logDedup('console_error', msg, 'error', 5000, {
        crumbs: this.breadcrumbs.slice(-6).join(' | '),
      }, true);
    };

    console.warn = (...args: unknown[]) => {
      origWarn(...args);
      const msg = args.map((a) => safeString(a, 160)).join(' ');
      if (msg.includes('[Telemetry]') || msg.includes('GPU stall due to ReadPixels')) return;
      this.logDedup('console_warn', msg, 'warn', 10000);
    };

    // Flush when page goes hidden or unloads
    document.addEventListener('visibilitychange', () => {
      this.log('visibility', `Page ${document.visibilityState}`, 'info', {
        state: document.visibilityState,
        vw: window.innerWidth,
        vh: window.innerHeight,
      });
      if (document.visibilityState === 'hidden') {
        this.flush(true);
      }
    });

    window.addEventListener('pagehide', () => {
      this.flush(true);
    });

    this.flushTimer = window.setInterval(() => {
      this.flush(false);
    }, FLUSH_INTERVAL_MS);
  }

  addBreadcrumb(note: string): void {
    const ts = Math.round(performance.now() / 100) / 10;
    this.breadcrumbs.push(`${ts}s:${note.slice(0, 64)}`);
    if (this.breadcrumbs.length > MAX_BREADCRUMBS) {
      this.breadcrumbs.shift();
    }
  }

  getRecentBreadcrumbs(count = 15): string[] {
    return this.breadcrumbs.slice(-count);
  }

  logDedup(
    kind: string,
    msg: string,
    level: LogLevel,
    windowMs: number,
    fields: Record<string, unknown> = {},
    immediate = false,
  ): void {
    const key = `${kind}:${msg.slice(0, 80)}`;
    const now = Date.now();
    const prev = this.dedupMap.get(key) ?? 0;
    if (now - prev < windowMs) return;
    this.dedupMap.set(key, now);
    this.log(kind, msg, level, fields, immediate);
  }

  log(
    kind: string,
    msg: string,
    level: LogLevel = 'info',
    fields: Record<string, unknown> = {},
    immediate = false,
  ): void {
    if (typeof window === 'undefined') return;
    if (this.sentCount + this.queue.length >= MAX_EVENTS_PER_SESSION && kind !== 'debug_snapshot') {
      return;
    }

    this.addBreadcrumb(`${kind}:${msg.slice(0, 42)}`);

    const event: TelemetryEvent = {
      _msg: msg.slice(0, 400),
      _time: new Date().toISOString(),
      app: 'spellkeep',
      build: APP_BUILD,
      session: this.sessionId,
      kind,
      level,
      ...fields,
    };

    this.queue.push(event);

    if (immediate || level === 'error' || this.queue.length >= MAX_BATCH_SIZE) {
      this.flush(false);
    }
  }

  async flushNow(): Promise<boolean> {
    if (this.queue.length === 0) return true;
    const batch = this.queue.splice(0, this.queue.length);
    const body = batch.map((e) => JSON.stringify(e)).join('\n');
    try {
      const res = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-ndjson' },
        body,
        keepalive: true,
      });
      if (res.ok) {
        this.sentCount += batch.length;
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  flush(useBeacon = false): void {
    if (this.queue.length === 0) return;
    if (this.sending && !useBeacon) return;

    const batch = this.queue.splice(0, this.queue.length);
    const body = batch.map((e) => JSON.stringify(e)).join('\n');

    if (useBeacon && typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      try {
        const blob = new Blob([body], { type: 'application/x-ndjson' });
        const ok = navigator.sendBeacon(ENDPOINT, blob);
        if (ok) {
          this.sentCount += batch.length;
          return;
        }
      } catch {
        // Fall through to keepalive fetch
      }
    }

    this.sending = true;
    fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-ndjson' },
      body,
      keepalive: true,
    })
      .then((res) => {
        if (res.ok) this.sentCount += batch.length;
      })
      .catch(() => {
        // Swallow silently — telemetry must never disrupt gameplay
      })
      .finally(() => {
        this.sending = false;
      });
  }

  destroy(): void {
    if (this.flushTimer !== null) {
      window.clearInterval(this.flushTimer);
      this.flushTimer = null;
    }
    this.flush(true);
  }
}

export const telemetry = new SessionLogger();
