// Hook over herdrAvailable (src/herdr/view.ts): Herdr is on and a host can show it.
import { useAppStore } from "@/app/store";
import { herdrAvailable } from "@/herdr/view";

export { herdrAvailable };

export function useHerdrAvailable(): boolean {
  return useAppStore(herdrAvailable);
}
