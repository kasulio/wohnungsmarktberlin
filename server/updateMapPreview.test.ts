import path from "node:path";
import { describe, expect, test } from "bun:test";
import sharp from "sharp";
import {
  MAP_PREVIEW_CENTER,
  MAP_PREVIEW_PIXEL_SIZE,
  MAP_PREVIEW_SCALE,
  buildBaseMapUrl,
  buildMarkerOverlays,
  composeMapPreview,
  latLngToMapPixel,
} from "./updateMapPreview";

describe("buildBaseMapUrl", () => {
  test("builds a short static map URL with no markers parameter", () => {
    const url = buildBaseMapUrl({
      mapId: "test-map-id",
      apiKey: "test-api-key",
    });

    expect(url.origin + url.pathname).toBe(
      "https://maps.googleapis.com/maps/api/staticmap",
    );
    expect(url.searchParams.get("markers")).toBeNull();
    expect(url.searchParams.get("center")).toBe(
      `${MAP_PREVIEW_CENTER.lat},${MAP_PREVIEW_CENTER.lng}`,
    );
    expect(url.searchParams.get("size")).toBe("640x640");
    expect(url.searchParams.get("scale")).toBe("2");
    expect(url.searchParams.get("map_id")).toBe("test-map-id");
    expect(url.searchParams.get("key")).toBe("test-api-key");
    expect(url.toString().length).toBeLessThan(300);
  });
});

describe("latLngToMapPixel", () => {
  test("projects the map center to the exact center pixel", () => {
    const { x, y } = latLngToMapPixel(
      MAP_PREVIEW_CENTER.lat,
      MAP_PREVIEW_CENTER.lng,
    );
    expect(x).toBeCloseTo(MAP_PREVIEW_PIXEL_SIZE / 2, 5);
    expect(y).toBeCloseTo(MAP_PREVIEW_PIXEL_SIZE / 2, 5);
  });

  test("projects north/south and east/west in expected directions", () => {
    const center = latLngToMapPixel(
      MAP_PREVIEW_CENTER.lat,
      MAP_PREVIEW_CENTER.lng,
    );
    const north = latLngToMapPixel(
      MAP_PREVIEW_CENTER.lat + 0.05,
      MAP_PREVIEW_CENTER.lng,
    );
    const east = latLngToMapPixel(
      MAP_PREVIEW_CENTER.lat,
      MAP_PREVIEW_CENTER.lng + 0.05,
    );

    expect(north.x).toBeCloseTo(center.x, 5);
    expect(north.y).toBeLessThan(center.y);
    expect(east.x).toBeGreaterThan(center.x);
    expect(east.y).toBeCloseTo(center.y, 5);
  });
});

describe("buildMarkerOverlays", () => {
  const dummyMarker = Buffer.from("marker");

  test("deduplicates identical coordinates and drops out-of-bounds points", () => {
    const overlays = buildMarkerOverlays(
      [
        {
          latitude: MAP_PREVIEW_CENTER.lat,
          longitude: MAP_PREVIEW_CENTER.lng,
        },
        {
          latitude: MAP_PREVIEW_CENTER.lat,
          longitude: MAP_PREVIEW_CENTER.lng,
        },
        // Far outside Berlin (Munich)
        { latitude: 48.1351, longitude: 11.582 },
        // Invalid coordinates
        { latitude: Number.NaN, longitude: 13.4 },
      ],
      dummyMarker,
      128,
      128,
    );

    expect(overlays).toHaveLength(1);
    expect(overlays[0]).toEqual({
      input: dummyMarker,
      left: 640 - 64,
      top: 640 - 64,
    });
  });

  test("sorts overlays deterministically from top to bottom", () => {
    const overlays = buildMarkerOverlays(
      [
        { latitude: 52.48, longitude: 13.4 },
        { latitude: 52.56, longitude: 13.4 },
        { latitude: 52.52, longitude: 13.4 },
      ],
      dummyMarker,
      128,
      128,
    );

    expect(overlays.map((o) => o.top)).toEqual(
      [...overlays.map((o) => o.top)].sort((a, b) => a - b),
    );
  });
});

describe("composeMapPreview", () => {
  test("composites markers onto a 1280x1280 base map including 1,000+ points", async () => {
    const baseMap = await sharp({
      create: {
        width: MAP_PREVIEW_PIXEL_SIZE,
        height: MAP_PREVIEW_PIXEL_SIZE,
        channels: 3,
        background: { r: 240, g: 245, b: 250 },
      },
    })
      .png({ palette: true })
      .toBuffer();

    const markerPath = path.join(process.cwd(), "public", "marker.png");
    const marker = await sharp(markerPath)
      .resize(64 * MAP_PREVIEW_SCALE, 64 * MAP_PREVIEW_SCALE)
      .png()
      .toBuffer();

    // Test single centered marker draws purple at (640, 640)
    const single = await composeMapPreview(baseMap, marker, [
      { latitude: MAP_PREVIEW_CENTER.lat, longitude: MAP_PREVIEW_CENTER.lng },
    ]);
    expect(single.markersRendered).toBe(1);
    const singleMeta = await sharp(single.image).metadata();
    expect(singleMeta.width).toBe(MAP_PREVIEW_PIXEL_SIZE);
    expect(singleMeta.height).toBe(MAP_PREVIEW_PIXEL_SIZE);
    expect(singleMeta.format).toBe("png");

    const { data, info } = await sharp(single.image)
      .raw()
      .toBuffer({ resolveWithObject: true });
    const centerIdx = (640 * info.width + 640) * info.channels;
    const r = data[centerIdx]!;
    const g = data[centerIdx + 1]!;
    const b = data[centerIdx + 2]!;
    // Center pixel should now be the purple marker core, not light gray background
    expect(r).toBeGreaterThan(g + 30);
    expect(b).toBeGreaterThan(g + 30);

    // Test 1,200 unique points across Berlin (far beyond Google's 16KB URL limit)
    const manyPoints = Array.from({ length: 1200 }, (_, i) => ({
      latitude: 52.42 + (i % 40) * 0.005,
      longitude: 13.2 + Math.floor(i / 40) * 0.012,
    }));
    const many = await composeMapPreview(baseMap, marker, manyPoints);
    expect(many.markersRendered).toBeGreaterThan(800);
    const manyMeta = await sharp(many.image).metadata();
    expect(manyMeta.width).toBe(MAP_PREVIEW_PIXEL_SIZE);
    expect(manyMeta.height).toBe(MAP_PREVIEW_PIXEL_SIZE);

    // Test empty flat list returns valid base map PNG
    const empty = await composeMapPreview(baseMap, marker, []);
    expect(empty.markersRendered).toBe(0);
    const emptyMeta = await sharp(empty.image).metadata();
    expect(emptyMeta.width).toBe(MAP_PREVIEW_PIXEL_SIZE);
  });
});
