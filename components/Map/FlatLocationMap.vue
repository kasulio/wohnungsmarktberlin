<script lang="ts" setup>
import { berlinCoordinates } from "~/data/coordinates";
import type { ListingCardDetailProps } from "~/types/listing-flat";

type MapFlat = ListingCardDetailProps & {
  address: ListingCardDetailProps["address"] & {
    latitude: number;
    longitude: number;
  };
};

const props = defineProps<{
  flats: ListingCardDetailProps[];
  selectedId: string | null;
}>();

const emit = defineEmits<{
  select: [id: string];
}>();

const mapFlats = computed((): MapFlat[] =>
  props.flats.filter(
    (flat): flat is MapFlat =>
      flat.address.latitude != null && flat.address.longitude != null,
  ),
);

const selectedFlat = computed(
  () => mapFlats.value.find((f) => f.id === props.selectedId) ?? null,
);

const center = computed(() =>
  selectedFlat.value
    ? {
        lat: selectedFlat.value.address.latitude,
        lng: selectedFlat.value.address.longitude,
      }
    : berlinCoordinates,
);
</script>

<template>
  <div
    class="h-full min-h-0 w-full overflow-hidden rounded-xl border border-black bg-white"
  >
    <div
      v-if="!mapFlats.length"
      class="flex h-full items-center justify-center p-4"
    >
      <p class="text-center text-xs text-main/55">Kein Standort verfügbar</p>
    </div>
    <MapBase
      v-else
      v-slot="{ gl }"
      class="h-full w-full"
      :center="center"
      :zoom="11"
      cooperative
    >
      <MapFlatMarker
        v-for="flat in mapFlats"
        :key="flat.id"
        :gl="gl"
        :flat="flat"
        :highlighted="flat.id === selectedId"
        @select="emit('select', $event.id)"
      />
    </MapBase>
  </div>
</template>
