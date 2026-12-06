import {createHash} from "node:crypto";
import {getDb} from "@/lib/firebaseAdmin";
import {readHostKey,hasHostKey} from "@/lib/liveHostAuth";
import {validPackId} from "@/lib/hostSession";

export const runtime="nodejs";
type Context={params:Promise<{packId:string}>};
type Player={name:string;cards:string[]};
const json=(data:object,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
const denied=()=>json({error:"This action is only available to the host."},403);
const playerId=(secret:string)=>createHash("sha256").update(secret).digest("hex");
function refs(id:string){
 const db=getDb(),pack=db.collection("bingoPacks").doc(id),live=pack.collection("live");
 return {db,pack,round:live.doc("round"),roster:live.doc("roster"),assignments:live.doc("assignments")};
}
function nameValid(v:unknown):v is string{
 return typeof v==="string"&&v.trim().length>0&&v.length<=64&&!/[\u0000-\u001f\u007f]/u.test(v);
}

export async function GET(req:Request,{params}:Context){
 const {packId}=await params,key=readHostKey(req);
 if(!validPackId(packId)) return json({error:"Game not found."},404);
 try{
  const {round,roster}=refs(packId),state=(await round.get()).data();
  if(!state) return json({error:"Live player requests aren’t available for this pack."},404);
  const players:Record<string,Player>=(await roster.get()).data()?.players||{};
  const open=!!state.lobbyEnabled, started=state.called.length>0;
  if(key&&hasHostKey(key,state.hostHash)) return json({open,started,players:Object.entries(players).map(([id,p])=>({id,...p}))});
  return json({open,started,player:open&&key?players[playerId(key)]||null:null});
 }catch{return json({error:"Couldn’t load this lobby. Try again."},503);}
}

export async function POST(req:Request,{params}:Context){
 const {packId}=await params,key=readHostKey(req);
 if(!key||!validPackId(packId)) return denied();
 let body:{action?:unknown;name?:unknown;id?:unknown;count?:unknown};
 try{
  const raw=await req.text();if(raw.length>1024) throw Error();
  body=JSON.parse(raw);if(!body||typeof body!=="object") throw Error();
 }catch{return json({error:"Invalid lobby request."},400);}
 try{
  const {db,pack,round,roster,assignments}=refs(packId);
  return await db.runTransaction(async tx=>{
   const state=(await tx.get(round)).data();
   if(!state) return json({error:"Game not found."},404);
   if(state.bundleMode) return json({error:"This pack uses private card bundles."},409);
   if(state.endedAt) return json({error:"This game has ended. Use your original card link to see the final calls."},409);
   const host=hasHostKey(key,state.hostHash);
   if(body.action==="open"){
    if(!host) return denied();
    if(state.called.length) return json({error:"Reset the round before opening player requests."},409);
    if(!state.lobbyEnabled) tx.update(round,{lobbyEnabled:true});
    return json({open:true});
   }
   if(!state.lobbyEnabled) return json({error:"The host hasn’t opened player requests."},409);
   const players:Record<string,Player>=(await tx.get(roster)).data()?.players||{};
   if(body.action==="join"){
    const id=playerId(key);
    if(players[id]) return json({player:players[id]});
    if(state.called.length) return json({error:"Wait for the host to open the next round."},409);
    if(!nameValid(body.name)) return json({error:"Enter a nickname up to 64 characters."},400);
    if(Object.keys(players).length>=500) return json({error:"This game’s player list is full."},409);
    const nickname=body.name.trim();
    if(Object.values(players).some(player=>player.name.toLowerCase()===nickname.toLowerCase()))
      return json({error:"That nickname is already in this game. If it’s yours, reopen from the original browser."},409);
    const player={name:nickname,cards:[]};
    tx.set(roster,{players:{...players,[id]:player}});
    return json({player});
   }
   if(body.action!=="approve"||!host) return denied();
   if(state.called.length) return json({error:"Card assignments are locked during the round."},409);
   const id=body.id,count=body.count;
   if(typeof id!=="string"||!/^[a-f0-9]{64}$/.test(id)||(count!==1&&count!==2)||!players[id]) return json({error:"Choose a waiting player and one or two cards."},400);
   if(players[id].cards.length) return json({player:players[id]});
   const cardIds:string[]=((await tx.get(pack)).data()?.cards||[]).map((c:{id:string})=>c.id);
   const names:Record<string,string>=(await tx.get(assignments)).data()?.names||{};
   const unavailable=new Set([...Object.keys(names),...Object.values(players).flatMap(p=>p.cards)]);
   const free=cardIds.filter(card=>!unavailable.has(card)).slice(0,count);
   if(free.length!==count) return json({error:"Not enough unused cards in this pack."},409);
   const player={...players[id],cards:free};
   tx.set(roster,{players:{...players,[id]:player}});
   tx.set(assignments,{names:{...names,...Object.fromEntries(free.map(card=>[card,player.name]))}});
   return json({player});
  });
 }catch{return json({error:"Couldn’t update the lobby. Try again."},503);}
}
