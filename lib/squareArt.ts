import art1 from "./square-art/art-1.json";
import art2 from "./square-art/art-2.json";
import art3 from "./square-art/art-3.json";
import art4 from "./square-art/art-4.json";
import art5 from "./square-art/art-5.json";
import art6 from "./square-art/art-6.json";
import art7 from "./square-art/art-7.json";
import art8 from "./square-art/art-8.json";
import art9 from "./square-art/art-9.json";

const pictures = new Map(Object.entries({...art1,...art2,...art3,...art4,...art5,...art6,...art7,...art8,...art9}));
const aliases = new Map(Object.entries({
  ph:"ph meter","air stone clog":"airstone clog","airstone clogged":"airstone clog",
  "deep water":"dwc","deep water culture":"dwc","water change":"res change",
  "leaf strip":"defoliate","neem debate":"neem oil","nanner panic":"bananas spotted",
  worms:"red wigglers",vermicompost:"castings","herm watch":"herm confirmed",
  "leaf taco":"taco leaves","late flower fade":"flower fade",
  "molybdenum def":"moly def","sugar leaf curl":"sugar curl",
  "pistils white":"white pistils","pistils orange":"orange pistils",
  "ladybugs released":"ladybugs","bud stacking":"bud stack","free":"joe's grows",
}));

export function getSquareArt(label:string):string|undefined {
  const key=label.trim().toLowerCase().replace(/[‘’]/g,"'").replace(/\s+/g," ");
  const picture=pictures.get(key) ?? pictures.get(aliases.get(key) ?? "");
  return picture ? `data:image/png;base64,${picture}` : undefined;
}
