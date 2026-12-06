import {readFileSync} from "node:fs";
import path from "node:path";
import {getSquareArt} from "@/lib/squareArt";
import {getCompactIcon} from "@/lib/compactIcons";

export function createPrintSquareArt() {
  const icons = new Map<string, string | undefined>();
  return function printIcon(label: string) {
    const illustration=getSquareArt(label);
    if(illustration) return illustration;
    const name = getCompactIcon(label)?.split("/").pop()?.replace(/\.webp$/, ".png");
    if (!name || !/^[a-z0-9-]+\.png$/.test(name)) return undefined;
    if (!icons.has(name)) {
      try {
        const png = readFileSync(path.join(process.cwd(), "public", "bingo-icons", name));
        icons.set(name, `data:image/png;base64,${png.toString("base64")}`);
      } catch { icons.set(name, undefined); }
    }
    return icons.get(name);
  }
}
