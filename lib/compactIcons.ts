import { getIconForLabel } from "./iconMap";

const available = new Set(['ph-meter', 'air-stone-clogged', 'algae-bloom', 'biofilm', 'brown-roots', 'ec-swing', 'foxtails', 'fungus-gnats', 'heat-stress', 'light-burn', 'low-oxygen', 'overflow-scare', 'overwatered', 'root-rot', 'salt-buildup', 'slime-roots', 'timer-fail', 'underwatered', 'vpd-off', 'white-roots']);

export function getCompactIcon(label: string): string | undefined {
  const filename = getIconForLabel(label)?.split("/").pop()?.replace(/\.png$/, "");
  return filename && available.has(filename) ? `/bingo-icons-small/${filename}.webp` : undefined;
}
