import { createHash } from "node:crypto";
import { mkdir, rename, stat } from "node:fs/promises";
import path from "node:path";
import { eq } from "drizzle-orm";
import sharp from "sharp";
import { createLogger } from "~/lib/logger";
import { publishableFlatFilter } from "~/lib/flat-publishability";
import { db } from "~/server/db/client";
import { address as addressTable, flat as flatTable } from "~/server/db/schema";
import { env } from "~/env";
import { createCoalescedRunner } from "~/server/lib/single-flight";
import { hashString } from "~/server/util";

// Avoid retaining libvips operation cache between 15m runs; cap threads to 2.
sharp.cache(false);
sharp.concurrency(2);

const log = createLogger("map-preview");

export const MAP_PREVIEW_CENTER = { lat: 52.520008, lng: 13.404954 } as const;
export const MAP_PREVIEW_ZOOM = 11;
export const MAP_PREVIEW_SIZE = 640;
export const MAP_PREVIEW_SCALE = 2;
export const MAP_PREVIEW_PIXEL_SIZE = MAP_PREVIEW_SIZE * MAP_PREVIEW_SCALE;

export const mapPreviewImagePath = path.join(
  process.cwd(),
  "public",
  "map-preview.png",
);

const markerImagePath = path.join(process.cwd(), "public", "marker.png");
const baseMapCacheDir = path.join(process.cwd(), ".cache");

export type GeoPoint = {
  latitude: number;
  longitude: number;
};

export type MapProjectionOptions = {
  center?: { lat: number; lng: number };
  zoom?: number;
  size?: number;
  scale?: number;
};

export type MarkerOverlay = {
  input: Buffer;
  left: number;
  top: number;
};

export function buildBaseMapUrl(options: {
  mapId: string;
  apiKey: string;
  center?: { lat: number; lng: number };
  zoom?: number;
  size?: number;
  scale?: number;
}): URL {
  const center = options.center ?? MAP_PREVIEW_CENTER;
  const zoom = options.zoom ?? MAP_PREVIEW_ZOOM;
  const size = options.size ?? MAP_PREVIEW_SIZE;
  const scale = options.scale ?? MAP_PREVIEW_SCALE;

  const url = new URL("https://maps.googleapis.com/maps/api/staticmap");
  url.searchParams.set("center", `${center.lat},${center.lng}`);
  url.searchParams.set("zoom", String(zoom));
  url.searchParams.set("size", `${size}x${size}`);
  url.searchParams.set("scale", String(scale));
  url.searchParams.set("map_id", options.mapId);
  url.searchParams.set("key", options.apiKey);
  return url;
}

function latLngToWorldPixel(
  lat: number,
  lng: number,
  zoom: number,
  scale: number,
): { x: number; y: number } {
  const worldSize = 256 * 2 ** zoom * scale;
  const x = ((lng + 180) / 360) * worldSize;
  const clampedLat = Math.max(-85.05112878, Math.min(85.05112878, lat));
  const sinLat = Math.sin((clampedLat * Math.PI) / 180);
  const y =
    (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * worldSize;
  return { x, y };
}

export function latLngToMapPixel(
  lat: number,
  lng: number,
  options: MapProjectionOptions = {},
): { x: number; y: number } {
  const center = options.center ?? MAP_PREVIEW_CENTER;
  const zoom = options.zoom ?? MAP_PREVIEW_ZOOM;
  const size = options.size ?? MAP_PREVIEW_SIZE;
  const scale = options.scale ?? MAP_PREVIEW_SCALE;
  const pixelSize = size * scale;

  const centerWorld = latLngToWorldPixel(center.lat, center.lng, zoom, scale);
  const pointWorld = latLngToWorldPixel(lat, lng, zoom, scale);

  return {
    x: pixelSize / 2 + (pointWorld.x - centerWorld.x),
    y: pixelSize / 2 + (pointWorld.y - centerWorld.y),
  };
}

export function buildMarkerOverlays(
  points: readonly GeoPoint[],
  markerBuffer: Buffer,
  markerWidth: number,
  markerHeight: number,
  options: MapProjectionOptions = {},
): MarkerOverlay[] {
  const size = options.size ?? MAP_PREVIEW_SIZE;
  const scale = options.scale ?? MAP_PREVIEW_SCALE;
  const pixelSize = size * scale;

  const seen = new Set<string>();
  const overlays: MarkerOverlay[] = [];

  for (const point of points) {
    if (!Number.isFinite(point.latitude) || !Number.isFinite(point.longitude)) {
      continue;
    }

    const { x, y } = latLngToMapPixel(point.latitude, point.longitude, options);
    const left = Math.round(x - markerWidth / 2);
    const top = Math.round(y - markerHeight / 2);

    if (
      left + markerWidth <= 0 ||
      left >= pixelSize ||
      top + markerHeight <= 0 ||
      top >= pixelSize
    ) {
      continue;
    }

    const key = `${left},${top}`;
    if (seen.has(key)) continue;
    seen.add(key);

    overlays.push({ input: markerBuffer, left, top });
  }

  overlays.sort((a, b) => a.top - b.top || a.left - b.left);
  return overlays;
}

export async function composeMapPreview(
  baseMapBuffer: Buffer,
  markerBuffer: Buffer,
  points: readonly GeoPoint[],
  options: MapProjectionOptions = {},
): Promise<{ image: Buffer; markersRendered: number }> {
  const markerMeta = await sharp(markerBuffer).metadata();
  const markerWidth = markerMeta.width ?? 64 * MAP_PREVIEW_SCALE;
  const markerHeight = markerMeta.height ?? 64 * MAP_PREVIEW_SCALE;

  const overlays = buildMarkerOverlays(
    points,
    markerBuffer,
    markerWidth,
    markerHeight,
    options,
  );

  let pipeline = sharp(baseMapBuffer);
  if (overlays.length > 0) {
    pipeline = pipeline.composite(overlays);
  }

  const image = await pipeline
    .png({ palette: true, compressionLevel: 9 })
    .toBuffer();

  return { image, markersRendered: overlays.length };
}

let cachedScaledMarker: Buffer | null = null;

async function getScaledMarkerBuffer(): Promise<Buffer> {
  if (cachedScaledMarker) return cachedScaledMarker;

  const source = Buffer.from(await Bun.file(markerImagePath).arrayBuffer());
  const meta = await sharp(source).metadata();
  const targetWidth = (meta.width ?? 64) * MAP_PREVIEW_SCALE;
  const targetHeight = (meta.height ?? 64) * MAP_PREVIEW_SCALE;

  cachedScaledMarker = await sharp(source)
    .resize(targetWidth, targetHeight)
    .png()
    .toBuffer();
  return cachedScaledMarker;
}

function getBaseMapCachePath(mapId: string): string {
  const key = createHash("sha256")
    .update(
      `${MAP_PREVIEW_CENTER.lat},${MAP_PREVIEW_CENTER.lng}|${MAP_PREVIEW_ZOOM}|${MAP_PREVIEW_SIZE}|${MAP_PREVIEW_SCALE}|${mapId}`,
    )
    .digest("hex")
    .slice(0, 12);
  return path.join(baseMapCacheDir, `map-preview-base-${key}.png`);
}

let cachedBaseMap: { cachePath: string; buffer: Buffer } | null = null;

async function getBaseMapBuffer(): Promise<Buffer> {
  const mapId = env.NUXT_PUBLIC_GOOGLE_MAPS_MAP_ID;
  const cachePath = getBaseMapCachePath(mapId);

  if (cachedBaseMap?.cachePath === cachePath) {
    return cachedBaseMap.buffer;
  }

  const diskFile = Bun.file(cachePath);
  if (await diskFile.exists()) {
    const buffer = Buffer.from(await diskFile.arrayBuffer());
    if (buffer.byteLength > 0) {
      cachedBaseMap = { cachePath, buffer };
      return buffer;
    }
  }

  const url = buildBaseMapUrl({
    mapId,
    apiKey: env.GOOGLE_MAPS_API_KEY,
  });

  log.info("fetching base map from Google Static Maps", { cachePath });
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) {
    const body = (await response.text().catch(() => ""))
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 300);
    throw new Error(
      `Google Static Maps returned HTTP ${response.status} ${response.statusText}${body ? `: ${body}` : ""}`,
    );
  }

  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.startsWith("image/")) {
    throw new Error(
      `Google Static Maps returned unexpected content-type "${contentType}"`,
    );
  }

  const buffer = Buffer.from(await response.arrayBuffer());
  await mkdir(baseMapCacheDir, { recursive: true });
  const tempBasePath = `${cachePath}.tmp`;
  await Bun.write(tempBasePath, buffer);
  await rename(tempBasePath, cachePath);

  cachedBaseMap = { cachePath, buffer };
  log.info("cached base map", { cachePath, bytes: buffer.byteLength });
  return buffer;
}

let cachedPreviewVersion: {
  mtimeMs: number;
  size: number;
  hash: string;
} | null = null;

function hashBytes(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex").slice(0, 16);
}

/** Hash of the publishable flat IDs, used by the cron task to detect changes. */
export async function computePublishableFlatsHash(): Promise<string> {
  const flatIds = (
    await db
      .select({ id: flatTable.id })
      .from(flatTable)
      .where(publishableFlatFilter())
  ).map((x) => x.id);
  return await hashString(flatIds.join(""));
}

/**
 * Content hash of the `public/map-preview.png` actually on disk. Using the file
 * hash (rather than the live DB flat-set hash) guarantees a visitor never caches
 * an old PNG under a new immutable URL before the 15-minute cron regenerates it.
 */
export async function getMapPreviewFileVersion(): Promise<string> {
  const info = await stat(mapPreviewImagePath).catch(() => null);
  if (!info) return "initial";
  if (
    cachedPreviewVersion &&
    cachedPreviewVersion.mtimeMs === info.mtimeMs &&
    cachedPreviewVersion.size === info.size
  ) {
    return cachedPreviewVersion.hash;
  }
  const bytes = new Uint8Array(
    await Bun.file(mapPreviewImagePath).arrayBuffer(),
  );
  const hash = hashBytes(bytes);
  cachedPreviewVersion = { mtimeMs: info.mtimeMs, size: info.size, hash };
  return hash;
}

export async function updateMapPreview() {
  log.info("updating map preview");

  const [baseMapBuffer, markerBuffer, coords] = await Promise.all([
    getBaseMapBuffer(),
    getScaledMarkerBuffer(),
    db
      .select({
        latitude: addressTable.latitude,
        longitude: addressTable.longitude,
      })
      .from(flatTable)
      .innerJoin(addressTable, eq(flatTable.addressId, addressTable.id))
      .where(publishableFlatFilter()),
  ]);

  const points: GeoPoint[] = [];
  for (const row of coords) {
    if (row.latitude != null && row.longitude != null) {
      points.push({
        latitude: row.latitude,
        longitude: row.longitude,
      });
    }
  }

  const { image, markersRendered } = await composeMapPreview(
    baseMapBuffer,
    markerBuffer,
    points,
  );

  const tempPreviewPath = `${mapPreviewImagePath}.tmp`;
  await Bun.write(tempPreviewPath, image);
  await rename(tempPreviewPath, mapPreviewImagePath);

  const info = await stat(mapPreviewImagePath).catch(() => null);
  if (info) {
    cachedPreviewVersion = {
      mtimeMs: info.mtimeMs,
      size: info.size,
      hash: hashBytes(image),
    };
  }

  log.info("map preview updated", {
    flats: coords.length,
    markersRendered,
    bytes: image.byteLength,
  });

  return true;
}

const generateMissingMapPreview = createCoalescedRunner(updateMapPreview);

/**
 * Call this inside a request handler, not at module top level: the dev server
 * bundles all routes into one module, so a failing top-level await there breaks
 * every route.
 */
export async function ensureMapPreview() {
  if (await Bun.file(mapPreviewImagePath).exists()) return;
  await generateMissingMapPreview();
}
