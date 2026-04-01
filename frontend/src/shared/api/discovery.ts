const DEFAULT_API_PORT = 8765;
const DISCOVERY_ENDPOINT = '/api/discovery';
const DISCOVERY_TIMEOUT_MS = 800;
const USER_DEFINED_API_URL_KEY = 'api_url';
const LAST_SUCCESSFUL_API_URL_KEY = 'sop_last_api_url';

function canUseDOM(): boolean {
  return typeof window !== 'undefined';
}

function safeReadStorage(key: string): string {
  if (!canUseDOM()) return '';
  try {
    return localStorage.getItem(key)?.trim() || '';
  } catch {
    return '';
  }
}

function safeWriteStorage(key: string, value: string) {
  if (!canUseDOM()) return;
  try {
    localStorage.setItem(key, value);
  } catch {
    // 忽略 localStorage 不可写的环境
  }
}

export function normalizeApiBaseURL(url: string): string {
  const trimmed = (url || '').trim();
  if (!trimmed) return '';
  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  return withProtocol.replace(/\/+$/, '');
}

function getQueryApiURL(): string {
  if (!canUseDOM()) return '';
  const urlParams = new URLSearchParams(window.location.search);
  return normalizeApiBaseURL(urlParams.get('api_url') || '');
}

function getCapacitorInjectedApiURL(): string {
  if (!canUseDOM()) return '';
  return normalizeApiBaseURL((window as unknown as { CAPACITOR_API_URL?: string }).CAPACITOR_API_URL || '');
}

function getCurrentOriginCandidate(): string {
  if (!canUseDOM()) return '';
  try {
    const { protocol, hostname, port } = window.location;
    if (!/^https?:$/i.test(protocol)) return '';
    if (Number(port || DEFAULT_API_PORT) !== DEFAULT_API_PORT) return '';
    return normalizeApiBaseURL(`${protocol}//${hostname}:${DEFAULT_API_PORT}`);
  } catch {
    return '';
  }
}

function uniqueUrls(urls: string[]): string[] {
  const seen = new Set<string>();
  const deduped: string[] = [];
  for (const rawUrl of urls) {
    const normalized = normalizeApiBaseURL(rawUrl);
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    deduped.push(normalized);
  }
  return deduped;
}

function isPrivateIPv4(ip: string): boolean {
  return (
    /^10\.\d+\.\d+\.\d+$/.test(ip) ||
    /^192\.168\.\d+\.\d+$/.test(ip) ||
    /^172\.(1[6-9]|2\d|3[0-1])\.\d+\.\d+$/.test(ip)
  );
}

async function detectLocalIPv4s(): Promise<string[]> {
  if (!canUseDOM()) return [];

  const PeerConnection =
    window.RTCPeerConnection ||
    (window as typeof window & {
      webkitRTCPeerConnection?: typeof RTCPeerConnection;
      mozRTCPeerConnection?: typeof RTCPeerConnection;
    }).webkitRTCPeerConnection ||
    (window as typeof window & {
      webkitRTCPeerConnection?: typeof RTCPeerConnection;
      mozRTCPeerConnection?: typeof RTCPeerConnection;
    }).mozRTCPeerConnection;

  if (!PeerConnection) return [];

  return new Promise((resolve) => {
    const found = new Set<string>();
    const pc = new PeerConnection({ iceServers: [] });
    const done = () => {
      try {
        pc.onicecandidate = null;
        pc.close();
      } catch {
        // ignore
      }
      resolve(Array.from(found));
    };

    const timer = window.setTimeout(done, 1500);

    pc.createDataChannel('sop-discovery');
    pc.onicecandidate = (event) => {
      const candidate = event.candidate?.candidate || '';
      const matches = candidate.match(/\b\d{1,3}(?:\.\d{1,3}){3}\b/g) || [];
      for (const match of matches) {
        if (isPrivateIPv4(match)) {
          found.add(match);
        }
      }
      if (!event.candidate) {
        window.clearTimeout(timer);
        done();
      }
    };

    pc.createOffer()
      .then((offer) => pc.setLocalDescription(offer))
      .catch(() => {
        window.clearTimeout(timer);
        done();
      });
  });
}

function buildSubnetCandidates(ip: string): string[] {
  const parts = ip.split('.');
  if (parts.length !== 4) return [];

  const prefix = parts.slice(0, 3).join('.');
  const localLast = Number(parts[3]);
  const priorityHosts = [localLast, 1, 2, 10, 100, 200];
  const hosts: number[] = [];
  const seen = new Set<number>();

  for (const host of priorityHosts) {
    if (host >= 1 && host <= 254 && !seen.has(host)) {
      seen.add(host);
      hosts.push(host);
    }
  }

  for (let host = 1; host <= 254; host++) {
    if (seen.has(host)) continue;
    hosts.push(host);
  }

  return hosts.map((host) => `http://${prefix}.${host}:${DEFAULT_API_PORT}`);
}

async function probeDiscovery(baseURL: string): Promise<string | null> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), DISCOVERY_TIMEOUT_MS);

  try {
    const response = await fetch(`${baseURL}${DISCOVERY_ENDPOINT}`, {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    });

    if (!response.ok) {
      return null;
    }

    const payload = await response.json().catch(() => null) as
      | { service?: string; base_urls?: string[] }
      | null;

    if (payload?.service && payload.service !== 'sop-server') {
      return null;
    }

    const canonical =
      Array.isArray(payload?.base_urls) && payload.base_urls.length > 0
        ? payload.base_urls[0]
        : baseURL;

    return normalizeApiBaseURL(canonical);
  } catch {
    return null;
  } finally {
    window.clearTimeout(timeoutId);
  }
}

async function probeCandidates(candidates: string[], concurrency: number): Promise<string> {
  if (!canUseDOM()) {
    throw new Error('discovery unavailable');
  }

  const deduped = uniqueUrls(candidates);
  if (deduped.length === 0) {
    throw new Error('no discovery candidates');
  }

  let index = 0;
  let found = '';

  async function worker() {
    while (!found && index < deduped.length) {
      const currentIndex = index++;
      const current = deduped[currentIndex];
      const hit = await probeDiscovery(current);
      if (hit && !found) {
        found = hit;
        return;
      }
    }
  }

  const workerCount = Math.max(1, Math.min(concurrency, deduped.length));
  await Promise.all(Array.from({ length: workerCount }, () => worker()));

  if (found) {
    return found;
  }

  throw new Error('backend not discovered');
}

function collectImmediateCandidates(): string[] {
  return uniqueUrls([
    getQueryApiURL(),
    safeReadStorage(USER_DEFINED_API_URL_KEY),
    safeReadStorage(LAST_SUCCESSFUL_API_URL_KEY),
    getCapacitorInjectedApiURL(),
    getCurrentOriginCandidate(),
    `http://127.0.0.1:${DEFAULT_API_PORT}`,
    `http://localhost:${DEFAULT_API_PORT}`,
  ]);
}

export function getInitialApiBaseURL(): string {
  const immediate = collectImmediateCandidates();
  return immediate[0] || '';
}

export function rememberSuccessfulApiBaseURL(baseURL: string) {
  const normalized = normalizeApiBaseURL(baseURL);
  if (normalized) {
    safeWriteStorage(LAST_SUCCESSFUL_API_URL_KEY, normalized);
  }
}

export async function resolveApiBaseURL(): Promise<string> {
  const immediateCandidates = collectImmediateCandidates();
  try {
    const directHit = await probeCandidates(immediateCandidates, 4);
    rememberSuccessfulApiBaseURL(directHit);
    return directHit;
  } catch {
    // fallback to subnet scan
  }

  const localIPs = await detectLocalIPv4s();
  for (const ip of localIPs) {
    try {
      const hit = await probeCandidates(buildSubnetCandidates(ip), 24);
      rememberSuccessfulApiBaseURL(hit);
      return hit;
    } catch {
      // continue scanning next subnet
    }
  }

  throw new Error('未发现可用的 SOP 后端服务');
}

export { DEFAULT_API_PORT, LAST_SUCCESSFUL_API_URL_KEY, USER_DEFINED_API_URL_KEY };
