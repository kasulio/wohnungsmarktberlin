<script
  lang="ts"
  setup
  generic="
    T extends {
      id: string;
      coldRentPrice: number | null;
      warmRentPrice: number | null;
      address: { latitude: number; longitude: number };
    }
  "
>
import "@fontsource/roboto/latin-700.css";
import type { Map as MapLibreMap, Marker } from "maplibre-gl";
import { formatPrimaryRent } from "~/utils/util";

const props = defineProps<{
  gl: { map: MapLibreMap; Marker: typeof Marker };
  flat: T;
  highlighted: boolean;
}>();

// The flat comes along so that a list of markers can share one handler and
// does not re-render while the tooltip follows the mouse.
const emit = defineEmits<{
  select: [flat: T, event: MouseEvent];
  enter: [flat: T, event: MouseEvent];
  leave: [];
}>();

const position = computed(() => ({
  lat: props.flat.address.latitude,
  lng: props.flat.address.longitude,
}));

const element = document.createElement("div");
const marker = new props.gl.Marker({
  element,
  // The pill hangs below its point.
  anchor: "top",
  // Whole-pixel positions make markers jitter against the moving map.
  subpixelPositioning: true,
}).setLngLat(position.value);

onMounted(() => marker.addTo(props.gl.map));
onBeforeUnmount(() => marker.remove());

watch(position, (value) => marker.setLngLat(value));
watchEffect(() => {
  element.style.zIndex = props.highlighted ? "10" : "1";
});
</script>

<template>
  <Teleport :to="element">
    <div
      class="pill group flex cursor-pointer items-center justify-center transition-transform duration-100"
      :class="highlighted ? 'scale-105' : ''"
      @click="emit('select', flat, $event)"
      @mouseenter="emit('enter', flat, $event)"
      @mouseleave="emit('leave')"
    >
      <div
        class="flex items-center gap-1 whitespace-nowrap rounded-full border border-main px-2.5 py-1 shadow-sm transition-colors duration-100"
        :class="highlighted ? 'bg-accent' : 'bg-primary group-hover:bg-accent'"
      >
        <IconHome class="h-3 w-3 text-secondary" />
        <span class="text-xs font-bold text-secondary">
          {{ formatPrimaryRent(flat, true) }}
        </span>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.pill {
  font-family: Roboto, Arial, sans-serif;
  line-height: normal;
}
</style>
