<script setup lang="ts">
import type { Track } from "../../types/radio";
defineProps<{ track: Track }>();
</script>

<template>
  <img class="ah-art" :src="track.artwork" alt="" draggable="false" />
</template>
