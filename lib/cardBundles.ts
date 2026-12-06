export const BUNDLE_PDF_PAGES = 50;
export type CardBundle = { token:string; name:string; cards:string[]; requestId:string };
export const validBundleToken=(value:unknown):value is string=>typeof value==="string" && /^[A-Za-z0-9_-]{43}$/.test(value);
export function bundleCards(ids:string[], unavailable:string[], count:number) {
  if(!Number.isInteger(count) || count<1 || count>ids.length) return null;
  const taken=new Set(unavailable);
  const result=ids.filter(id=>!taken.has(id)).slice(0,count);
  return result.length===count?result:null;
}
