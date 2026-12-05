// The install of Herdr 2 (change herdr2-maintenance): Settings > Herdr 2 and the start guide run the same steps.
import { useAppStore } from "@/app/store";
import { HC_LOCAL_HOST_ID } from "@/domain/herdr";
import { platform } from "@/platform";

/** Runs the official installer of herdr.dev, then saves the hc program that Toko finds and refreshes this computer.
 * Returns the path of hc (null: not found) and the text of the toast. Rejects with the error of the installer. */
export async function installHerdr2(): Promise<{ program: string | null; message: string }> {
  await platform.herdr.installHc();
  const program = await platform.herdr.locateHc();
  const { settings, setSettings, refreshHerdr } = useAppStore.getState();
  if (program !== null && program !== settings.herdr.hc.program) {
    setSettings({ herdr: { ...settings.herdr, hc: { ...settings.herdr.hc, program } } });
  }
  void refreshHerdr(HC_LOCAL_HOST_ID);
  return { program, message: program === null ? "The installer finished, but hc was not found." : "Herdr 2 is installed." };
}
