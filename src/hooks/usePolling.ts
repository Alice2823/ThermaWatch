import { useSensorPolling } from './useSensorPolling';
import { useMockPolling } from './useMockPolling';
import { useSettingsStore } from '../stores';

function isTauriEnvironment(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

/**
 * Unified polling hook. Use this in pages instead of directly calling
 * useMockPolling or useSensorPolling.
 */
export function usePolling(): void {
  const demoMode = useSettingsStore((state) => state.demoMode);

  if (isTauriEnvironment() && !demoMode) {
    useSensorPolling();
  } else {
    useMockPolling();
  }
}
