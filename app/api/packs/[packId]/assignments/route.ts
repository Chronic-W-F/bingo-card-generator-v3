import { getDb } from "@/lib/firebaseAdmin";
import { readHostKey, hasHostKey } from "@/lib/liveHostAuth";
import { validPackId } from "@/lib/hostSession";

export const runtime = "nodejs";
type Context = { params: Promise<{ packId: string }> };
const json = (data: object, status = 200) =>
  Response.json(data, {status,headers:{"Cache-Control":"private, no-store"}});
const forbidden = () => json({error:"Use the private host link to access card assignments."},403);
const nameRule = /^[^\u0000-\u001f\u007f]*$/u;

function refs(packId: string) {
  const db = getDb();
  const pack = db.collection("bingoPacks").doc(packId);
  return {db,pack,round:pack.collection("live").doc("round"),names:pack.collection("live").doc("assignments")};
}

export async function GET(req:Request, {params}:Context) {
  const {packId} = await params;
  const key = readHostKey(req);
  if (!key || !validPackId(packId)) return forbidden();
  try {
    const {round,names} = refs(packId);
    if (!hasHostKey(key,(await round.get()).data()?.hostHash)) return forbidden();
    return json({names:(await names.get()).data()?.names || {}});
  } catch {
    return json({error:"Couldn’t load assigned names. Try again."},503);
  }
}

export async function PATCH(req:Request, {params}:Context) {
  const {packId} = await params;
  const key = readHostKey(req);
  if (!key || !validPackId(packId)) return forbidden();
  let cardId:string, name:string;
  try {
    const raw = await req.text();
    if(raw.length>1024) return json({error:"Name is too long."},400);
    ({cardId,name}=JSON.parse(raw));
    if(typeof cardId!=="string" || !/^[a-zA-Z0-9_-]{1,80}$/.test(cardId) ||
       typeof name!=="string" || name.length>64 || !nameRule.test(name)) throw Error();
    name=name.trim();
  } catch {
    return json({error:"Enter a valid nickname up to 64 characters."},400);
  }
  try {
    const {db,pack,round,names}=refs(packId);
    return await db.runTransaction(async tx=>{
      const state=(await tx.get(round)).data();
      if(!hasHostKey(key,state?.hostHash)) return forbidden();
      if(state?.endedAt) return Response.json({error:"This game has ended."},{status:409});
      if(state?.bundleCardIds?.includes(cardId)) return json({error:"This card uses the nickname from its private bundle."},409);
      if(state?.called?.length) return json({error:"Nicknames are locked until the next round."},409);
      const cardExists=(await tx.get(pack)).data()?.cards?.some((card:{id:string})=>card.id===cardId);
      if(!cardExists) return json({error:"That card is not part of this game."},404);
      if(state?.lobbyEnabled) {
        const players=Object.values((await tx.get(round.parent.doc("roster"))).data()?.players||{}) as {cards:string[]}[];
        if(players.some(player=>player.cards.includes(cardId))) return json({error:"This card uses the nickname from the player request."},409);
      }
      const map={...((await tx.get(names)).data()?.names || {})};
      if(name) map[cardId]=name; else delete map[cardId];
      tx.set(names,{names:map});
      return json({name});
    });
  } catch {
    return json({error:"Couldn’t sync the name to the host. Try again."},503);
  }
}
