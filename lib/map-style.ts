import type {
  ExpressionSpecification,
  LayerSpecification,
  Map as MapLibreMap,
  StyleSpecification,
} from "maplibre-gl";
import { ringbahnCoordinates } from "~/data/coordinates";

const color = {
  land: "#F5F4F5",
  park: "#C2F0D6",
  water: "#90DAEE",
  building: "#EBE9EC",
  road: "#DDDFEA",
  roadCasing: "#C6CBDF",
  motorway: "#A9B5D8",
  rail: "#CFCFD6",
  border: "#8E9299",
  ring: "#513668",
  station: "#4A5A78",
  label: "#4B4F57",
  labelStrong: "#202124",
  labelWater: "#2F7F9C",
  halo: "#FFFFFF",
};

const name: ExpressionSpecification = [
  "coalesce",
  ["get", "name:de"],
  ["get", "name"],
];
const isClass = (...classes: string[]): ExpressionSpecification => [
  "match",
  ["get", "class"],
  classes,
  true,
  false,
];
const byZoom = (...stops: number[]): ExpressionSpecification =>
  [
    "interpolate",
    ["exponential", 1.5],
    ["zoom"],
    ...stops,
  ] as unknown as ExpressionSpecification;
const tiles = { source: "tiles" } as const;
const round = { "line-cap": "round", "line-join": "round" } as const;

const major = isClass("primary", "secondary", "trunk");
const small = isClass("tertiary", "minor", "service");

/** Numbered signs like the blue "111" and the yellow "96". */
const roadSigns = {
  autobahn: { prefix: "A ", fill: "#2F62B5", text: "#FFFFFF", minzoom: 8.5 },
  bundesstrasse: {
    prefix: "B ",
    fill: "#F8DB6B",
    text: "#3B3410",
    minzoom: 9.5,
  },
} as const;

function roadSign(kind: keyof typeof roadSigns): LayerSpecification {
  const { prefix, text, minzoom } = roadSigns[kind];
  return {
    id: `sign-${kind}`,
    type: "symbol",
    ...tiles,
    "source-layer": "transportation_name",
    minzoom,
    filter: [
      "all",
      ["has", "ref"],
      ["==", ["slice", ["get", "ref"], 0, 2], prefix],
      ["<=", ["length", ["get", "ref"]], 6],
    ],
    layout: {
      "symbol-placement": "line",
      "symbol-spacing": 450,
      "text-field": ["slice", ["get", "ref"], 2],
      "text-font": ["Noto Sans Bold"],
      "text-size": 9.5,
      "text-rotation-alignment": "viewport",
      "icon-rotation-alignment": "viewport",
      "icon-image": kind,
      "icon-text-fit": "both",
      "icon-text-fit-padding": [1, 4, 1, 4],
      "text-padding": 30,
    },
    paint: { "text-color": text },
  };
}

const layers: LayerSpecification[] = [
  {
    id: "land",
    type: "background",
    paint: { "background-color": color.land },
  },
  {
    id: "green",
    type: "fill",
    ...tiles,
    "source-layer": "landcover",
    filter: isClass("wood", "grass"),
    paint: { "fill-color": color.park, "fill-antialias": false },
  },
  {
    id: "cemetery",
    type: "fill",
    ...tiles,
    "source-layer": "landuse",
    filter: isClass("cemetery"),
    paint: { "fill-color": color.park },
  },
  {
    id: "water",
    type: "fill",
    ...tiles,
    "source-layer": "water",
    paint: { "fill-color": color.water },
  },
  {
    id: "waterway",
    type: "line",
    ...tiles,
    "source-layer": "waterway",
    paint: {
      "line-color": color.water,
      "line-width": byZoom(9, 0.5, 14, 2, 18, 8),
    },
  },
  {
    id: "building",
    type: "fill",
    ...tiles,
    "source-layer": "building",
    minzoom: 13.5,
    paint: {
      "fill-color": color.building,
      "fill-opacity": ["interpolate", ["linear"], ["zoom"], 13.5, 0, 15, 1],
    },
  },
  {
    id: "rail",
    type: "line",
    ...tiles,
    "source-layer": "transportation",
    minzoom: 11,
    filter: [
      "all",
      isClass("rail", "transit"),
      ["!", ["has", "service"]],
      ["!=", ["get", "brunnel"], "tunnel"],
    ],
    paint: {
      "line-color": color.rail,
      "line-width": byZoom(11, 0.5, 15, 1.5, 18, 3),
    },
  },
  {
    id: "road-small",
    type: "line",
    ...tiles,
    "source-layer": "transportation",
    minzoom: 12,
    filter: small,
    layout: round,
    paint: {
      "line-color": color.road,
      "line-width": byZoom(12, 0.4, 14, 1.8, 18, 14),
    },
  },
  {
    id: "road-major-casing",
    type: "line",
    ...tiles,
    "source-layer": "transportation",
    minzoom: 11,
    filter: major,
    layout: round,
    paint: {
      "line-color": color.roadCasing,
      "line-width": byZoom(11, 2, 14, 6, 18, 24),
    },
  },
  {
    id: "road-major",
    type: "line",
    ...tiles,
    "source-layer": "transportation",
    minzoom: 8,
    filter: major,
    layout: round,
    paint: {
      "line-color": color.road,
      "line-width": byZoom(8, 0.6, 11, 1.4, 14, 4.5, 18, 21),
    },
  },
  {
    id: "motorway",
    type: "line",
    ...tiles,
    "source-layer": "transportation",
    minzoom: 6,
    filter: ["all", isClass("motorway"), ["!=", ["get", "brunnel"], "tunnel"]],
    layout: round,
    paint: {
      "line-color": color.motorway,
      "line-width": byZoom(6, 0.8, 11, 2, 14, 5, 18, 22),
    },
  },
  {
    id: "city-border",
    type: "line",
    ...tiles,
    "source-layer": "boundary",
    filter: ["==", ["get", "admin_level"], 4],
    paint: {
      "line-color": color.border,
      "line-width": 0.8,
      "line-dasharray": [3, 3],
    },
  },
  {
    id: "ringbahn",
    type: "line",
    source: "ringbahn",
    layout: round,
    paint: {
      "line-color": color.ring,
      "line-width": 3,
      "line-opacity": 1,
    },
  },
  {
    id: "label-road",
    type: "symbol",
    ...tiles,
    "source-layer": "transportation_name",
    minzoom: 12.5,
    filter: isClass("primary", "secondary", "tertiary", "minor", "trunk"),
    layout: {
      "symbol-placement": "line",
      "symbol-spacing": 350,
      "text-field": name,
      "text-font": ["Noto Sans Regular"],
      "text-size": ["interpolate", ["linear"], ["zoom"], 14, 10, 18, 13],
    },
    paint: {
      "text-color": color.label,
      "text-halo-color": color.halo,
      "text-halo-width": 1.4,
    },
  },
  {
    id: "station",
    type: "symbol",
    ...tiles,
    "source-layer": "poi",
    minzoom: 13,
    filter: [
      "all",
      isClass("railway"),
      ["match", ["get", "subclass"], ["station", "subway"], true, false],
    ],
    layout: {
      "text-field": name,
      "text-font": ["Noto Sans Bold"],
      "text-size": 10.5,
      "text-max-width": 8,
      "text-padding": 12,
    },
    paint: {
      "text-color": color.station,
      "text-halo-color": color.halo,
      "text-halo-width": 1.5,
    },
  },
  {
    id: "label-water",
    type: "symbol",
    ...tiles,
    "source-layer": "water_name",
    minzoom: 11,
    layout: {
      "text-field": name,
      "text-font": ["Noto Sans Italic"],
      "text-size": 11,
      "text-max-width": 7,
    },
    paint: { "text-color": color.labelWater },
  },
  roadSign("autobahn"),
  roadSign("bundesstrasse"),
  {
    id: "label-quarter",
    type: "symbol",
    ...tiles,
    "source-layer": "place",
    minzoom: 10,
    maxzoom: 15.5,
    filter: isClass("suburb", "village"),
    layout: {
      "text-field": name,
      "text-font": ["Noto Sans Regular"],
      "text-size": 10.5,
      "text-transform": "uppercase",
      "text-letter-spacing": 0.08,
      "text-max-width": 7,
      "text-padding": 10,
    },
    paint: {
      "text-color": color.label,
      "text-halo-color": color.halo,
      "text-halo-width": 1.5,
    },
  },
  {
    id: "label-city",
    type: "symbol",
    ...tiles,
    "source-layer": "place",
    maxzoom: 11,
    filter: isClass("city", "town"),
    layout: {
      "text-field": name,
      "text-font": ["Noto Sans Bold"],
      "text-size": ["match", ["get", "class"], "city", 17, 11.5],
      "symbol-sort-key": ["get", "rank"],
    },
    paint: {
      "text-color": color.labelStrong,
      "text-halo-color": color.halo,
      "text-halo-width": 1.8,
    },
  },
];

export const mapStyle: StyleSpecification = {
  version: 8,
  glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
  sources: {
    tiles: { type: "vector", url: "https://tiles.openfreemap.org/planet" },
    ringbahn: {
      type: "geojson",
      data: {
        type: "Feature",
        properties: {},
        geometry: {
          type: "Polygon",
          coordinates: [
            [...ringbahnCoordinates, ringbahnCoordinates[0]!].map((p) => [
              p.lng,
              p.lat,
            ]),
          ],
        },
      },
    },
  },
  layers,
};

function drawRoadSign(fill: string): ImageData {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 24;
  const context = canvas.getContext("2d")!;
  context.fillStyle = fill;
  context.strokeStyle = "#FFFFFF";
  context.lineWidth = 2;
  context.beginPath();
  context.roundRect(1, 1, 22, 22, 6);
  context.fill();
  context.stroke();
  return context.getImageData(0, 0, 24, 24);
}

/** The signs stretch to fit their number, so they are drawn, not downloaded. */
export function addRoadSignImages(map: MapLibreMap) {
  for (const [name, { fill }] of Object.entries(roadSigns)) {
    map.addImage(name, drawRoadSign(fill), {
      pixelRatio: 2,
      stretchX: [[10, 14]],
      stretchY: [[10, 14]],
      content: [4, 4, 20, 20],
    });
  }
}
