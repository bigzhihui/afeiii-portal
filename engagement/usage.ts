/** Explicit operation hooks. Never accept content, file names, URLs or errors. */
export function usageEvent(phase: 'entry' | 'download' | 'format_ok' | 'format_error', tool?: string) {
  if (typeof document === 'undefined' || typeof crypto === 'undefined' || !crypto.randomUUID) {
    return;
  }
  document.dispatchEvent(new CustomEvent('afeiii:usage', { detail: { id: crypto.randomUUID(), phase, tool } }));
}

export function usageOperation(tool?: string) {
  const id = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : '';
  let finished = false;
  const emit = (phase: string) => {
    if (!id || typeof document === 'undefined') {
      return;
    }
    document.dispatchEvent(new CustomEvent('afeiii:usage', { detail: { id, phase, tool } }));
  };
  const finish = (phase: string) => {
    if (!finished) {
      finished = true;
      emit(phase);
    }
  };
  emit('start');
  return {
    success: () => finish('success'),
    failure: () => finish('failure'),
    cancel: () => finish('cancel'),
    noSaving: () => finish('no_saving'),
    download() {
      emit('download');
    },
  };
}
