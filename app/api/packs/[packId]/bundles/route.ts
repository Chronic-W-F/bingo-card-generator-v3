import {randomBytes} from "node:crypto";
import {getDb} from "@/lib/firebaseAdmin";
import {hasHostKey,readHostKey} from "@/lib/liveHostAuth";
import {validPackId} from "@/lib/hostSession";
import {bundleCards,validBundleToken,type CardBundle} from "@/lib/cardBundles";
import {parseCardQuantity} from "@/lib/packSafety";
export const runtime="nodejs";
const json=(data:object,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer"}});
const deny=()=>json({error:"Open Digital Cards & Winners with the private host link."},403);
const missing=()=>json({error:"This card bundle link was not found."},404);
type Context={params:Promise<{packId:string}>};
function refs(packId:string){
  const db=getDb(), pack=db.collection("bingoPacks").doc(packId), live=pack.collection("live");
  return {db,pack,round:live.doc("round"), registry:live.doc("bundles"), assignments:live.doc("assignments")};
}
const cardIds=(data:FirebaseFirestore.DocumentData|undefined):string[]=>Array.isArray(data?.cards)?data.cards.map((c:{id:string})=>c.id):[];
export async function GET(req:Request,{params}:Context){
  const {packId}=await params;
  if(!validPackId(packId))return missing();
  const token=new URL(req.url).searchParams.get("token");
  try{
    const {pack,round,registry,assignments}=refs(packId);
    if(token!==null){
      if(!validBundleToken(token))return missing();
      const records:CardBundle[]=(await registry.get()).data()?.records || [];
      const bundle=records.find(record=>record.token===token);
      if(!bundle)return missing();
      const saved=(await pack.get()).data();
      if(!saved)return missing();
      return json({name:bundle.name,title:saved.title,cards:bundle.cards,tieNotice:saved.tieNotice});
    }
    const key=readHostKey(req);
    if(!key)return deny();
    const state=(await round.get()).data();
    if(!hasHostKey(key,state?.hostHash))return deny();
    const [saved,stored,names]=await Promise.all([pack.get(),registry.get(),assignments.get()]);
    const records:CardBundle[]=stored.data()?.records || [];
    const ids=cardIds(saved.data());
    const assigned=new Set(Object.keys(names.data()?.names || {}));
    const issued=records.reduce((n,b)=>n+b.cards.length,0);
    return json({total:ids.length,issued,remaining:ids.filter(id=>!assigned.has(id)).length,
      locked:!!(state?.bundleLocked || state?.endedAt || state?.called?.length || state?.retiredIds?.length),
      lobby:!!state?.lobbyEnabled,bundles:records.map(({token,name,cards})=>({token,name,count:cards.length}))});
  }catch{return json({error:"Couldn’t load card bundles. Try again."},503);}
}
export async function POST(req:Request,{params}:Context){
  const {packId}=await params,key=readHostKey(req);
  if(!validPackId(packId)||!key)return deny();
  let name:string, requestId:string, count:number|null;
  try{
    const raw=await req.text();
    if(raw.length>1024)throw Error();
    const body=JSON.parse(raw);
    name=typeof body.name==="string"?body.name.trim():"";
    requestId=body.requestId;
    count=parseCardQuantity(body.count);
    if(!name||name.length>64||/[\p{Cc}\p{Cf}]/u.test(name)||typeof requestId!=="string"||!/^[a-f\d-]{36}$/i.test(requestId)||count===null)throw Error();
  }catch{return json({error:"Enter a nickname (up to 64 characters) and a valid card count."},400);}
  try{
    const {db,pack,round,registry,assignments}=refs(packId);
    return await db.runTransaction(async tx=>{
      const state=(await tx.get(round)).data();
      if(!state||!hasHostKey(key,state.hostHash))return deny();
      const records:CardBundle[]=(await tx.get(registry)).data()?.records || [];
      const existing=records.find(record=>record.requestId===requestId);
      if(existing)return existing.name===name&&existing.cards.length===count?json({token:existing.token,name,count}):json({error:"This request already reserved a different bundle."},409);
      if(state.lobbyEnabled)return json({error:"This pack uses the shared lobby. Create a separate pack to use private bundles."},409);
      if(state.bundleLocked||state.endedAt||state.called?.length||state.retiredIds?.length)
        return json({error:"The card list is locked because play has started."},409);
      const ids=cardIds((await tx.get(pack)).data());
      const names:Record<string,string>=(await tx.get(assignments)).data()?.names || {};
      const held=[...Object.keys(names),...records.flatMap(record=>record.cards)];
      const picked=bundleCards(ids,held,count!);
      if(!picked)return json({error:`Only ${ids.filter(id=>!new Set(held).has(id)).length} unused cards remain. Try a smaller number.`},409);
      const token=randomBytes(32).toString("base64url");
      tx.set(registry,{records:[...records,{token,name,cards:picked,requestId}]});
      tx.set(assignments,{names:{...names,...Object.fromEntries(picked.map(id=>[id,name]))}});
      tx.update(round,{bundleMode:true,bundleCardIds:[...(state.bundleCardIds || []),...picked]});
      return json({token,name,count},201);
    });
  }catch{return json({error:"Couldn’t confirm the bundle. Retry before sending a link."},503);}
}
