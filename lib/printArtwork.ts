import {readFile} from "node:fs/promises";
import path from "node:path";

export function validBannerUpload(value: unknown): value is string {
 return typeof value === "string" && value.length <= 280000 &&
  /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(value);
}

export async function printableArtwork(value: unknown): Promise<string | undefined> {
 if (validBannerUpload(value)) return value;
 if (typeof value !== "string" || !/^\/(?:banners|bingo-icons)\/[A-Za-z0-9_-]+\.(?:png|jpe?g)$/i.test(value)) return undefined;
 try {
  const bytes=await readFile(path.join(process.cwd(),"public",value.slice(1)));
  return `data:image/${value.endsWith(".png")?"png":"jpeg"};base64,${bytes.toString("base64")}`;
 } catch {return undefined;}
}
