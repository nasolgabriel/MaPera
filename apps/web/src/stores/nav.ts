import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import {
  DEFAULT_NAV_PREFERENCES,
  plusHoldOptionFor,
  readNavPreferences,
  writeNavPreferences,
  type PlusHoldAction,
  type PlusStyle,
} from '../navigation/navSettings';

export const useNavStore = defineStore('nav', () => {
  const plusStyle = ref<PlusStyle>(DEFAULT_NAV_PREFERENCES.plusStyle);
  const plusHoldAction = ref<PlusHoldAction>(DEFAULT_NAV_PREFERENCES.plusHoldAction);
  const hydrated = ref(false);

  const holdOption = computed(() => plusHoldOptionFor(plusHoldAction.value));

  function persist(): void {
    writeNavPreferences({
      plusStyle: plusStyle.value,
      plusHoldAction: plusHoldAction.value,
    });
  }

  function hydrate(): void {
    if (hydrated.value) return;
    const saved = readNavPreferences();
    plusStyle.value = saved.plusStyle;
    plusHoldAction.value = saved.plusHoldAction;
    hydrated.value = true;
  }

  function setPlusStyle(next: PlusStyle): void {
    plusStyle.value = next;
    persist();
  }

  function setPlusHoldAction(next: PlusHoldAction): void {
    plusHoldAction.value = next;
    persist();
  }

  return {
    plusStyle,
    plusHoldAction,
    holdOption,
    hydrated,
    hydrate,
    setPlusStyle,
    setPlusHoldAction,
  };
});
