import { onBeforeUnmount, onMounted, ref } from "vue";

// This is deliberately a development-only, explicit override. Production builds
// and ordinary local browsing retain the approved artwork paths.
const enabledByQuery = import.meta.env.DEV
  && typeof window !== "undefined"
  && new URLSearchParams(window.location.search).get("ultrawidePreview") === "1";
const query = "(min-width: 1920px) and (min-aspect-ratio: 2/1)";

export function useUltrawidePreview() {
  const active = ref(false);
  let media: MediaQueryList | undefined;
  const sync = () => { active.value = Boolean(enabledByQuery && media?.matches); };

  onMounted(() => {
    media = matchMedia(query);
    sync();
    media.addEventListener("change", sync);
  });
  onBeforeUnmount(() => media?.removeEventListener("change", sync));

  return { ultrawidePreview: active };
}

