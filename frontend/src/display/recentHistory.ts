const DISPLAY_HISTORY_STORAGE_KEY = 'sop_display_recent:v1';
const MAX_HISTORY_ITEMS = 20;
const MAX_PAGES_PER_ENTRY = 120;

export type DisplayHistorySource = 'push' | 'browse' | 'history';

export interface DisplayHistoryEntry {
  id: string;
  kind: 'pages' | 'pdf';
  source: DisplayHistorySource;
  jobName: string;
  pdfUrl?: string;
  pdfPath?: string;
  pdfName?: string;
  category?: string;
  machine?: string;
  process?: string;
  previewPath?: string;
  pages: SearchResult[];
  pageCount: number;
  viewedAt: number;
}

export interface DisplayHistorySeed {
  source?: DisplayHistorySource;
  jobName?: string;
  pdfUrl?: string;
  pdfPath?: string;
  pdfName?: string;
  category?: string;
  machine?: string;
  process?: string;
  imagePath?: string;
  imageUrl?: string;
  pageNum?: number;
  pages?: SearchResult[];
}

function normalizeText(value?: string): string {
  return (value || '').trim();
}

function stripOrigin(value?: string): string {
  const normalized = normalizeText(value);
  if (!normalized) return '';

  try {
    const base = typeof window !== 'undefined' ? window.location.origin : 'http://localhost';
    const parsed = new URL(normalized, base);
    return `${parsed.pathname}${parsed.search}`;
  } catch {
    return normalized;
  }
}

function normalizePages(seed: DisplayHistorySeed): SearchResult[] {
  const rawPages = seed.pages && seed.pages.length > 0
    ? seed.pages
    : ((seed.imageUrl || seed.imagePath)
      ? [{ image_url: seed.imageUrl, image_path: seed.imagePath, page_num: seed.pageNum ?? 0 }]
      : []);

  return rawPages
    .filter(page => page.image_url || page.image_path)
    .slice()
    .sort((a, b) => (a.page_num || 0) - (b.page_num || 0))
    .slice(0, MAX_PAGES_PER_ENTRY)
    .map(page => ({
      image_url: page.image_url || '',
      image_path: page.image_path || '',
      page_num: page.page_num || 0,
    }));
}

function sanitizeEntry(entry: unknown): DisplayHistoryEntry | null {
  if (!entry || typeof entry !== 'object') return null;

  const record = entry as Partial<DisplayHistoryEntry>;
  if (!record.id || typeof record.id !== 'string') return null;
  if (record.kind !== 'pages' && record.kind !== 'pdf') return null;
  if (record.source !== 'push' && record.source !== 'browse' && record.source !== 'history') return null;

  const pages = Array.isArray(record.pages)
    ? record.pages
        .filter(page => page && typeof page === 'object')
        .map(page => {
          const item = page as SearchResult;
          return {
            image_url: item.image_url || '',
            image_path: item.image_path || '',
            page_num: item.page_num || 0,
          };
        })
        .filter(page => page.image_url || page.image_path)
    : [];

  return {
    id: record.id,
    kind: record.kind,
    source: record.source,
    jobName: normalizeText(record.jobName),
    pdfUrl: normalizeText(record.pdfUrl) || undefined,
    pdfPath: normalizeText(record.pdfPath) || undefined,
    pdfName: normalizeText(record.pdfName) || undefined,
    category: normalizeText(record.category) || undefined,
    machine: normalizeText(record.machine) || undefined,
    process: normalizeText(record.process) || undefined,
    previewPath: normalizeText(record.previewPath) || undefined,
    pages,
    pageCount: typeof record.pageCount === 'number' ? record.pageCount : pages.length,
    viewedAt: typeof record.viewedAt === 'number' ? record.viewedAt : Date.now(),
  };
}

function persist(entries: DisplayHistoryEntry[]) {
  if (typeof window === 'undefined') return;

  try {
    localStorage.setItem(DISPLAY_HISTORY_STORAGE_KEY, JSON.stringify(entries));
  } catch {
    // 忽略 localStorage 容量限制
  }
}

export function loadDisplayHistory(): DisplayHistoryEntry[] {
  if (typeof window === 'undefined') return [];

  try {
    const raw = localStorage.getItem(DISPLAY_HISTORY_STORAGE_KEY);
    if (!raw) return [];

    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    return parsed
      .map(sanitizeEntry)
      .filter((entry): entry is DisplayHistoryEntry => !!entry)
      .sort((a, b) => b.viewedAt - a.viewedAt)
      .slice(0, MAX_HISTORY_ITEMS);
  } catch {
    return [];
  }
}

export function clearDisplayHistory(): DisplayHistoryEntry[] {
  if (typeof window !== 'undefined') {
    localStorage.removeItem(DISPLAY_HISTORY_STORAGE_KEY);
  }
  return [];
}

export function rememberDisplayHistory(seed: DisplayHistorySeed): DisplayHistoryEntry[] {
  const pages = normalizePages(seed);
  const previewPath = pages[0]?.image_url || pages[0]?.image_path || normalizeText(seed.imageUrl) || normalizeText(seed.imagePath);
  const pdfUrl = stripOrigin(seed.pdfUrl);
  const pdfPath = normalizeText(seed.pdfPath);
  const pdfName = normalizeText(seed.pdfName);
  const jobName = normalizeText(seed.jobName) || pdfName;
  const kind: DisplayHistoryEntry['kind'] = pages.length > 0 ? 'pages' : 'pdf';
  const identity = pdfPath || pdfUrl || `${jobName}|${stripOrigin(previewPath)}`;

  if (!identity || (!previewPath && !pdfUrl)) {
    return loadDisplayHistory();
  }

  const nextEntry: DisplayHistoryEntry = {
    id: `${kind}:${identity}`,
    kind,
    source: seed.source || 'browse',
    jobName,
    pdfUrl: pdfUrl || undefined,
    pdfPath: pdfPath || undefined,
    pdfName: pdfName || undefined,
    category: normalizeText(seed.category) || undefined,
    machine: normalizeText(seed.machine) || undefined,
    process: normalizeText(seed.process) || undefined,
    previewPath: previewPath || undefined,
    pages,
    pageCount: pages.length,
    viewedAt: Date.now(),
  };

  const nextHistory = [nextEntry, ...loadDisplayHistory().filter(item => item.id !== nextEntry.id)]
    .slice(0, MAX_HISTORY_ITEMS);

  persist(nextHistory);
  return nextHistory;
}
