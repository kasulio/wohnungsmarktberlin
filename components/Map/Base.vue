<script lang="ts" setup>
import "maplibre-gl/dist/maplibre-gl.css";
import type { Map as MapLibreMap, Marker } from "maplibre-gl";

type LatLng = { lat: number; lng: number };

const props = defineProps<{
  /** The camera glides there whenever one of these changes. */
  center: LatLng;
  zoom: number;
  /** Zoom and fullscreen buttons. */
  controls?: boolean;
  /** What fullscreen shows; by default only the map itself. */
  fullscreenTarget?: HTMLElement | null;
  /** Leave plain scrolling and one-finger swipes to the page. */
  cooperative?: boolean;
}>();

const emit = defineEmits<{ mapClick: [] }>();

const container = ref<HTMLElement | null>(null);
const gl = shallowRef<{ map: MapLibreMap; Marker: typeof Marker } | null>(null);
const failed = ref(false);
let draggedSincePress = false;

onMounted(async () => {
  try {
    const [library, worker, { mapStyle, addRoadSignImages }] =
      await Promise.all([
        import("maplibre-gl"),
        import("maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url"),
        import("~/lib/map-style"),
      ]);
    if (!container.value) return;
    // The library cannot find its worker file once it is bundled.
    library.setWorkerUrl(worker.default);
    const map = new library.Map({
      container: container.value,
      style: mapStyle,
      center: props.center,
      zoom: props.zoom,
      minZoom: 5,
      maxZoom: 19,
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      cooperativeGestures: props.cooperative,
      attributionControl: { compact: false },
      locale: {
        "Map.Title": "Karte der Wohnungen",
        "NavigationControl.ZoomIn": "Vergrößern",
        "NavigationControl.ZoomOut": "Verkleinern",
        "FullscreenControl.Enter": "Vollbild",
        "FullscreenControl.Exit": "Vollbild beenden",
        "CooperativeGesturesHandler.WindowsHelpText":
          "Zum Zoomen Strg gedrückt halten und scrollen",
        "CooperativeGesturesHandler.MacHelpText":
          "Zum Zoomen ⌘ gedrückt halten und scrollen",
        "CooperativeGesturesHandler.MobileHelpText":
          "Karte mit zwei Fingern bewegen",
      },
    });
    map.touchZoomRotate.disableRotation();
    map.keyboard.disableRotation();
    if (props.controls) {
      const isTouch = window.matchMedia("(pointer: coarse)").matches;
      map.addControl(
        new library.FullscreenControl({
          container: props.fullscreenTarget ?? container.value,
          // iPhones have no element fullscreen. The control then fills the page
          // to enter, but may call the native API to exit and get stuck.
          pseudo: isTouch || !document.fullscreenEnabled,
        }),
      );
      map.addControl(
        new library.NavigationControl({ showCompass: false }),
        "bottom-right",
      );
    }
    map.once("style.load", () => addRoadSignImages(map));
    map.on("mousedown", () => (draggedSincePress = false));
    map.on("touchstart", () => (draggedSincePress = false));
    map.on("dragstart", () => (draggedSincePress = true));
    gl.value = { map: markRaw(map), Marker: library.Marker };
  } catch (error) {
    console.error(error);
    failed.value = true;
  }
});
onBeforeUnmount(() => {
  gl.value?.map.remove();
  gl.value = null;
});

watch(
  () => [props.center.lat, props.center.lng, props.zoom],
  () => {
    // Selecting a flat can resize the map; mid-flight that would end off-centre.
    gl.value?.map.resize();
    gl.value?.map.flyTo({ center: props.center, zoom: props.zoom });
  },
  { flush: "post" },
);

/** A drag that starts on a marker ends in a click event on it. */
function swallowClickAfterDrag(event: MouseEvent) {
  if (!draggedSincePress) return;
  draggedSincePress = false;
  event.stopPropagation();
}

function onClick(event: MouseEvent) {
  if (event.target instanceof Element && event.target.matches("canvas")) {
    emit("mapClick");
  }
}
</script>

<template>
  <div>
    <!-- isolate: marker z-indexes stay below whatever lies on top of the map -->
    <div
      ref="container"
      class="map isolate h-full w-full"
      @click.capture="swallowClickAfterDrag"
      @click="onClick"
    />
    <p
      v-if="failed"
      class="absolute inset-0 flex items-center justify-center p-8 text-center"
    >
      Die Karte kann in diesem Browser nicht angezeigt werden.
    </p>
    <slot
      v-if="gl"
      :gl="gl"
    />
  </div>
</template>

<style scoped>
.map :deep(.maplibregl-ctrl-attrib) {
  padding: 1px 6px;
  background: rgb(255 255 255 / 0.8);
  font-size: 10px;
  line-height: 16px;
}
@media (pointer: coarse) {
  .map :deep(.maplibregl-ctrl-group button) {
    width: 44px;
    height: 44px;
  }
}
</style>
