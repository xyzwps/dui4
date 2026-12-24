import { createMemo, getOwner, runWithOwner } from "solid-js";
import type { MatchFilterMap, Path, PathMatch, RouteDescription, SearchParams, SetSearchParams } from "./types";

const hasSchemeRegex = /^(?:[a-z0-9]+:)?\/\//i;
const trimPathRegex = /^\/+|(\/)\/+$/g;
const schemeAuthorityRegex = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\/[^/?#]*/;

export const mockBase = "http://sr";

export interface ParsedPath extends Path {
  raw: string;
}

export function encodePathname(path: string): string {
  const withSlash = path.startsWith("/") ? path : `/${path}`;
  let encoded = "";
  for (const ch of withSlash) {
    const code = ch.codePointAt(0)!;
    const needsEncode = code <= 0x1f || code >= 0x7f || ' "#<>?`{}'.includes(ch);
    encoded += needsEncode ? encodeURIComponent(ch) : ch;
  }
  return encoded;
}

export function parsePath(raw: string): ParsedPath {
  let value = typeof raw === "string" ? raw : "";
  const schemeMatch = schemeAuthorityRegex.exec(value);
  if (schemeMatch) value = value.slice(schemeMatch[0].length);
  let hash = "";
  const hashIndex = value.indexOf("#");
  if (hashIndex >= 0) {
    hash = value.slice(hashIndex);
    value = value.slice(0, hashIndex);
  }
  let search = "";
  const queryIndex = value.indexOf("?");
  if (queryIndex >= 0) {
    search = value.slice(queryIndex);
    value = value.slice(0, queryIndex);
  }
  const pathname = encodePathname(value || "/");
  return { pathname, search, hash, raw };
}

function decodeQueryPart(part: string): string {
  const plus = part.replace(/\+/g, " ");
  try {
    return decodeURIComponent(plus);
  } catch {
    return plus;
  }
}

function encodeQueryPart(part: string): string {
  return encodeURIComponent(part)
    .replace(/[!'()~]/g, (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`)
    .replace(/%20/g, "+");
}

interface QueryEntry {
  key: string;
  value: string;
}

function parseQueryEntries(search: string): QueryEntry[] {
  const entries: QueryEntry[] = [];
  if (!search) return entries;
  const body = search[0] === "?" ? search.slice(1) : search;
  if (!body) return entries;
  for (const part of body.split("&")) {
    if (!part) continue;
    const eq = part.indexOf("=");
    const rawKey = eq < 0 ? part : part.slice(0, eq);
    const rawValue = eq < 0 ? "" : part.slice(eq + 1);
    entries.push({ key: decodeQueryPart(rawKey), value: decodeQueryPart(rawValue) });
  }
  return entries;
}

export function extractSearchParams(search: string): SearchParams {
  const params: SearchParams = {};
  for (const { key, value } of parseQueryEntries(search)) {
    if (key in params) {
      const existing = params[key];
      if (Array.isArray(existing)) existing.push(value);
      else params[key] = [existing ?? "", value];
    } else {
      params[key] = value;
    }
  }
  return params;
}

export function normalizePath(path: string, omitSlash = false): string {
  const s = path.replace(trimPathRegex, "$1");
  return s ? (omitSlash || /^[?#]/.test(s) ? s : `/${s}`) : "";
}

export function resolvePath(base: string, path: string, from?: string): string | undefined {
  if (hasSchemeRegex.test(path)) {
    return undefined;
  }
  const basePath = normalizePath(base);
  const fromPath = from && normalizePath(from);
  let result = "";
  if (!fromPath || path.startsWith("/")) {
    result = basePath;
  } else if (fromPath.toLowerCase().indexOf(basePath.toLowerCase()) !== 0) {
    result = basePath + fromPath;
  } else {
    result = fromPath;
  }
  return (result || "/") + normalizePath(path, !result);
}

export function invariant<T>(value: T | null | undefined, message: string): T {
  if (value == null) {
    throw new Error(message);
  }
  return value;
}

export function joinPaths(from: string, to: string): string {
  return normalizePath(from).replace(/\/*(\*.*)?$/g, "") + normalizePath(to);
}

function matchSegment(input: string, filter: unknown): boolean {
  const isEqual = (s: unknown) => s === input;
  if (filter === undefined) {
    return true;
  }
  if (typeof filter === "string") {
    return isEqual(filter);
  }
  if (typeof filter === "function") {
    return (filter as (s: string) => boolean)(input);
  }
  if (Array.isArray(filter)) {
    return (filter as readonly string[]).some(isEqual);
  }
  if (filter instanceof RegExp) {
    return filter.test(input);
  }
  return false;
}

export function createMatcher(
  path: string,
  partial?: boolean,
  matchFilters?: MatchFilterMap,
): (location: string) => PathMatch | null {
  const [pattern, splat] = path.split("/*", 2);
  const segments = (pattern ?? "").split("/").filter(Boolean);
  const len = segments.length;
  return (location) => {
    const locSegments = location.split("/").filter(Boolean);
    const lenDiff = locSegments.length - len;
    if (lenDiff < 0 || (lenDiff > 0 && splat === undefined && !partial)) {
      return null;
    }
    const match: PathMatch = {
      path: len ? "" : "/",
      params: {},
    };
    const matchFilter = (s: string) => (matchFilters === undefined ? undefined : matchFilters[s]);
    for (let i = 0; i < len; i++) {
      const segment = segments[i]!;
      const dynamic = segment[0] === ":";
      const locSegment = dynamic ? locSegments[i]! : locSegments[i]!.toLowerCase();
      const key = dynamic ? segment.slice(1) : segment.toLowerCase();
      if (dynamic && matchSegment(locSegment, matchFilter(key))) {
        match.params[key] = locSegment;
      } else if (dynamic || !matchSegment(locSegment, key)) {
        return null;
      }
      match.path += `/${locSegment}`;
    }
    if (splat) {
      const remainder = lenDiff ? locSegments.slice(-lenDiff).join("/") : "";
      if (matchSegment(remainder, matchFilter(splat))) {
        match.params[splat] = remainder;
      } else {
        return null;
      }
    }
    return match;
  };
}

export function scoreRoute(route: RouteDescription): number {
  const [pattern, splat] = route.pattern.split("/*", 2);
  const segments = (pattern ?? "").split("/").filter(Boolean);
  return segments.reduce(
    (score, segment) => score + (segment.startsWith(":") ? 2 : 3),
    segments.length - (splat === undefined ? 0 : 1),
  );
}

export function createMemoObject<T extends object>(fn: () => T): T {
  const map = new Map<string | symbol, () => unknown>();
  const owner = getOwner();
  return new Proxy({} as T, {
    get(_, property) {
      if (!map.has(property)) {
        runWithOwner(owner, () =>
          map.set(
            property,
            createMemo(() => (fn() as Record<string | symbol, unknown>)[property]),
          ),
        );
      }
      return map.get(property)!();
    },
    getOwnPropertyDescriptor() {
      return {
        enumerable: true,
        configurable: true,
      };
    },
    ownKeys() {
      return Reflect.ownKeys(fn());
    },
    has(_, property) {
      return property in fn();
    },
  });
}

export function mergeSearchString(search: string, params: SetSearchParams): string {
  const entries = parseQueryEntries(search);
  for (const [key, value] of Object.entries(params)) {
    const isArray = Array.isArray(value);
    if (value == null || value === "" || (isArray && value.length === 0)) {
      for (let i = entries.length - 1; i >= 0; i--) {
        if (entries[i]!.key === key) entries.splice(i, 1);
      }
    } else if (isArray) {
      for (let i = entries.length - 1; i >= 0; i--) {
        if (entries[i]!.key === key) entries.splice(i, 1);
      }
      for (const item of value) entries.push({ key, value: String(item) });
    } else {
      const idx = entries.findIndex((entry) => entry.key === key);
      if (idx >= 0) {
        entries[idx] = { key, value: String(value) };
        for (let i = entries.length - 1; i > idx; i--) {
          if (entries[i]!.key === key) entries.splice(i, 1);
        }
      } else {
        entries.push({ key, value: String(value) });
      }
    }
  }
  if (!entries.length) return "";
  return `?${entries.map((entry) => `${encodeQueryPart(entry.key)}=${encodeQueryPart(entry.value)}`).join("&")}`;
}

export function expandOptionals(pattern: string): string[] {
  const match = /(\/?:[^/]+)\?/.exec(pattern);
  if (!match) return [pattern];
  const prefix = pattern.slice(0, match.index);
  let suffix = pattern.slice(match.index + match[0].length);
  let prefixWithParam = prefix + match[1];
  const prefixes = [prefix, prefixWithParam];
  // Optional params expand in order so earlier params keep precedence.
  let next = /^(\/:[^/]+)\?/.exec(suffix);
  while (next) {
    prefixWithParam += next[1];
    prefixes.push(prefixWithParam);
    suffix = suffix.slice(next[0].length);
    next = /^(\/:[^/]+)\?/.exec(suffix);
  }
  const results: string[] = [];
  for (const expansion of expandOptionals(suffix)) {
    for (const p of prefixes) results.push(p + expansion);
  }
  return results;
}
