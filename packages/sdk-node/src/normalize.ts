const UUID_SEGMENT_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NUMERIC_SEGMENT_RE = /^\d+$/;
const OBJECT_ID_SEGMENT_RE = /^[0-9a-f]{24}$/i;

/**
 * Normalizes a raw HTTP path or URL into a bounded route pattern so per-endpoint
 * percentiles are not fragmented by dynamic IDs or query strings.
 */
export function normalizeRoutePattern(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (!trimmed) return "/";

  let pathname = trimmed;
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      pathname = new URL(trimmed).pathname;
    } catch {
      pathname = trimmed;
    }
  } else {
    const queryOrHashIdx = pathname.search(/[?#]/);
    if (queryOrHashIdx !== -1) {
      pathname = pathname.slice(0, queryOrHashIdx);
    }
  }

  const normalizedSegments = pathname
    .split("/")
    .filter((seg) => seg.length > 0)
    .map((segment) => {
      if (
        UUID_SEGMENT_RE.test(segment) ||
        NUMERIC_SEGMENT_RE.test(segment) ||
        OBJECT_ID_SEGMENT_RE.test(segment)
      ) {
        return ":id";
      }
      return segment;
    });

  if (normalizedSegments.length === 0) {
    return "/";
  }

  return `/${normalizedSegments.join("/")}`;
}
