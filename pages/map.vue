<script setup lang="ts">
const config = useRuntimeConfig();
const pageDescription =
  "Berliner Mietwohnungen auf der Karte – sieh auf einen Blick, wo günstige Wohnungen in deinem Wunschbezirk verfügbar sind.";
useSeoMeta({
  title: "Karte",
  description: pageDescription,
  ogTitle: "Wohnungskarte Berlin | WohnungsMarktBerlin",
  ogDescription: pageDescription,
  ogUrl: `${config.public.deploymentUrl}/map`,
  twitterTitle: "Wohnungskarte Berlin | WohnungsMarktBerlin",
  twitterDescription: pageDescription,
});
definePageMeta({
  pageTransition: {
    name: "rotate",
  },
});

const {
  flatsQuery,
  mapFlats,
  mapCenter,
  mapZoom,
  mapContainer,
  selectedFlat,
  isTouch,
  tooltipPos,
  isMarkerHighlighted,
  onMarkerClick,
  onMarkerMouseEnter,
  onMarkerMouseLeave,
  onMapMouseMove,
  dismissCard,
} = useMapFlats();

await flatsQuery;

const countText = computed(() => {
  const total = flatsQuery.data.value?.totalElementsCount ?? 0;
  const filtered = flatsQuery.data.value?.filteredElementsCount ?? 0;
  if (filtered === 0) {
    return "Keine Wohnungen";
  }
  if (filtered === total) {
    return `${total} Wohnungen`;
  }
  return `${filtered} von ${total} Wohnungen`;
});
</script>

<template>
  <div class="flex h-full w-full flex-col">
    <div class="mb-4 md:mb-6">
      <h1 class="text-xl leading-tight text-main">
        {{ countText }}
      </h1>
    </div>
    <Filters
      :result-count="flatsQuery.data.value?.filteredElementsCount ?? null"
      :total-count="flatsQuery.data.value?.totalElementsCount ?? null"
      :show-bar-count="false"
    />
    <div
      ref="mapContainer"
      class="relative h-full min-h-[70vh] grow overflow-hidden rounded-xl bg-background"
      @mousemove="onMapMouseMove"
    >
      <MapBase
        v-slot="{ gl }"
        class="absolute inset-0"
        :center="mapCenter"
        :zoom="mapZoom"
        :fullscreen-target="mapContainer"
        controls
        @map-click="dismissCard"
      >
        <MapFlatMarker
          v-for="flat in mapFlats"
          :key="flat.id"
          :gl="gl"
          :flat="flat"
          :highlighted="isMarkerHighlighted(flat.id)"
          @select="onMarkerClick"
          @enter="onMarkerMouseEnter"
          @leave="onMarkerMouseLeave"
        />
      </MapBase>

      <MapFlatPreview
        v-if="selectedFlat && !isTouch"
        :flat="selectedFlat"
        variant="tooltip"
        :position="tooltipPos"
      />

      <MapFlatPreview
        v-if="selectedFlat && isTouch"
        :flat="selectedFlat"
        variant="card"
        @dismiss="dismissCard"
      />
    </div>
  </div>
</template>
