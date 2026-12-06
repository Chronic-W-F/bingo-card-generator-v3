// app/caller/page.tsx
"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";

import {hostKeyName,sameCalls,PATTERNS,isPattern,type Pattern,type CallSnapshot} from "@/lib/liveCalls";
import {readProgress,validPackId,type CallerState} from "@/lib/hostSession";

const POOL_KEY = "grower-bingo:pool:v1";
const CALLER_STATE_KEY = "grower-bingo:callerState:v1";
const LAST_PACK_KEY = "grower-bingo:lastPackId:v1";
const LAST_GENERATED_PACK_KEY = "grower-bingo:lastGeneratedPack:v1";

function packCallerKey(packId: string) {
  return `grower-bingo:callerState:${packId}`;
}

function normalizeLines(text: string): string[] {
  return text
    .split(/\r?\n/g)
    .map((s) => s.trim())
    .filter(Boolean);
}

function uniqCaseSensitive(items: string[]) {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const it of items) {
    if (seen.has(it)) continue;
    seen.add(it);
    out.push(it);
  }
  return out;
}

function shuffle<T>(arr: T[]) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = a[i];
    a[i] = a[j];
    a[j] = tmp;
  }
  return a;
}

function safeJsonParse<T>(raw: string | null): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function saveCallerStateEverywhere(state: CallerState) {
  try {
    window.localStorage.setItem(CALLER_STATE_KEY, JSON.stringify(state));
    window.localStorage.setItem(packCallerKey(state.packId), JSON.stringify(state));
    window.localStorage.setItem(LAST_PACK_KEY, state.packId);
    return true;
  } catch {
    return false;
  }
}

function formatSavedAt(ts: number | null) {
  if (!ts) return "Never";
  try {
    return new Date(ts).toLocaleString();
  } catch {
    return "Saved";
  }
}

function resolveBestPackId(): string {
  const explicit = new URLSearchParams(window.location.search).get("pack");
  if (explicit !== null) return validPackId(explicit) ? explicit : "";
  const lp = window.localStorage.getItem(LAST_PACK_KEY) || "";

  // Prefer the last generated pack (fixes "stuck packId" after regenerating)
  const restored = safeJsonParse<any>(window.localStorage.getItem(LAST_GENERATED_PACK_KEY));
  const restoredPackId = restored?.cardsPack?.packId || restored?.requestKey || "";

  return validPackId(lp) ? lp : validPackId(restoredPackId) ? restoredPackId : "";
}

export default function CallerPage() {
  const [endedAt,setEndedAt]=useState<number|null>(null);
  const [live,setLive]=useState<boolean|null>(null);
  const [hostKey,setHostKey]=useState("");
  const [winnerIds,setWinnerIds]=useState<string[]>([]);
  const [winnerNames,setWinnerNames]=useState<Record<string,string>>({});
  const [pattern,setPattern]=useState<Pattern>("blackout");
  const [syncing,setSyncing]=useState(false);
  const [needsReload,setNeedsReload]=useState(false);
  const revision=useRef(0),mutationInFlight=useRef(false);
  const cannotDraw=!!endedAt || syncing || needsReload || live===null || (live && !hostKey);
  const [packId, setPackId] = useState<string>("");
  const [opening, setOpening] = useState(true);
  const [retry, setRetry] = useState(0);
  const [packInput,setPackInput] = useState("");
  const [gameTitle,setGameTitle] = useState("");


  // Let mobile type freely; clamp only when drawing / blur.
  const [drawCountInput, setDrawCountInput] = useState<string>("10");

  const [poolText, setPoolText] = useState<string>("");
  const [poolItems, setPoolItems] = useState<string[]>([]);

  const [remaining, setRemaining] = useState<string[]>([]);
  const [called, setCalled] = useState<string[]>([]);
  const [lastBatch, setLastBatch] = useState<string[]>([]);
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);

  const [statusMsg, setStatusMsg] = useState<string>("");
  const [error, setError] = useState<string>("");

  // confirm modal
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmCount, setConfirmCount] = useState<number>(0);
  const [confirmPreview, setConfirmPreview] = useState<string[]>([]);

  const uniqueCount = poolItems.length;

  const drawCount = useMemo(() => {
    const raw = Number.parseInt(drawCountInput, 10);
    if (!Number.isFinite(raw)) return live ? 1 : 10;
    return Math.max(1, Math.min(50, raw));
  }, [drawCountInput,live]);

  function applyProgress(state: CallerState) {
    setPoolText(state.pool.join("\n"));
    setPoolItems(state.pool);
    setRemaining(state.remaining);
    setCalled(state.called);
    setLastBatch(state.lastBatch);
    setLastSavedAt(state.savedAt);
  }

  useEffect(() => {
    let cancelled=false;
    setOpening(true);setError("");setLive(null);setNeedsReload(false);
    async function openGame() {
      const id=resolveBestPackId();
      setPackId(id);
      if(!id) return;
      let cached:{title?:string;usedItems?:string[]}|null=null, state:CallerState|null=null, key="";
      try {
        cached=safeJsonParse(localStorage.getItem(`grower-bingo:pack:${id}`));
        state=readProgress(localStorage.getItem(packCallerKey(id))||"",id) ||
          readProgress(localStorage.getItem(CALLER_STATE_KEY)||"",id);
        key=localStorage.getItem(hostKeyName(id))||"";
      } catch {}
      const transfer = new URLSearchParams(location.hash.slice(1)).get("host");
      if (transfer && /^[A-Za-z0-9_-]{43}$/.test(transfer)) {
        key=transfer;
        try {
          localStorage.setItem(hostKeyName(id),key);
          history.replaceState(history.state,"",location.pathname+location.search);
        } catch {}
      }
      const req=await fetch(`/api/packs/${encodeURIComponent(id)}/calls?fresh=1`,{
        cache:"no-store",signal:AbortSignal.timeout(10000),
      });
      if(!req.ok) throw new Error("Couldn’t check live calls. Retry the game.");
      const liveData:CallSnapshot=await req.json();
      let data=cached;
      if (!data?.usedItems?.length && !state) {
        const res=await fetch(`/api/packs/${encodeURIComponent(id)}?view=caller`,{
          cache:"no-store",signal:AbortSignal.timeout(12000),
        });
        if (!res.ok) throw new Error(res.status===404?"Game not found. Check the game ID.":"Couldn’t open the game. Please retry.");
        data=(await res.json()).pack;
      }
      if(cancelled) return;
      revision.current=liveData.revision;
      setLive(liveData.enabled);setHostKey(key);
      setEndedAt(liveData.endedAt || null);
      setWinnerIds(liveData.winnerIds || []);
      setWinnerNames(liveData.winnerNames || {});
      setPattern(isPattern(liveData.pattern)?liveData.pattern:"blackout");
      setDrawCountInput(liveData.enabled ? "1" : "10");
      const pool=state?.pool || uniqCaseSensitive((data?.usedItems || []).filter(item=>typeof item==="string" && item.trim()));
      if(pool.length<24) throw new Error("This game doesn’t have enough squares to call.");
      const authoritative=liveData.enabled?liveData.called:state?.called||[];
      const savedMatches=state && sameCalls(state.called,authoritative);
      const calledSet=new Set(authoritative);
      applyProgress(savedMatches && state?state:{packId:id,savedAt:null,pool,remaining:shuffle(pool.filter(x=>!calledSet.has(x))),called:authoritative,lastBatch:[]});
      setGameTitle(data?.title||"");
      setStatusMsg(liveData.endedAt?"This game is closed. Final results are preserved.":liveData.enabled?(key?"Live calls are ready.":"This browser has the game link, but not its host controls. Open Caller in the browser that generated the cards."):"Older game: cards can be marked by hand, but live calls are not available.");
    }
    openGame().catch(e=>{
      if(!cancelled) setError(e.name==="TimeoutError"?"The game took too long to load. Please retry.":e.message);
    }).finally(()=>{if(!cancelled)setOpening(false);});
    return ()=>{cancelled=true;};
  },[retry]);

  // Keep edits separate from the active deck until the host saves and reshuffles.
  function persistPoolOnly(items: string[]) {
    try {
      window.localStorage.setItem(POOL_KEY, items.join("\n"));
    } catch {
      // ignore
    }
  }

  async function saveProgress(state:CallerState, success:string, selected?:Pattern) {
    if(cannotDraw || mutationInFlight.current) return;
    if(live) {
      mutationInFlight.current=true;
      setSyncing(true);
      setStatusMsg("Sending calls to player cards…");
      try {
        const result=await fetch(`/api/packs/${encodeURIComponent(packId)}/calls`,{
          method:"PUT",headers:{"Content-Type":"application/json",Authorization:`Bearer ${hostKey}`},
          body:JSON.stringify({called:state.called,revision:revision.current,pattern:selected}),signal:AbortSignal.timeout(10000),
        });
        const body=await result.json();
        if(!result.ok){
          const error=new Error(body.error||"Couldn’t confirm what players received.");
          if(result.status===409 && String(body.error).startsWith("Approve or name")) error.name="LobbyError";
          throw error;
        }
        revision.current=body.revision;
        setWinnerIds(body.winnerIds || []);
        setWinnerNames(body.winnerNames || {});
        if(isPattern(body.pattern)) setPattern(body.pattern);
        if(Array.isArray(body.called) && body.called.length < state.called.length){
          const pending=state.called.slice(body.called.length);
          const accepted=new Set(body.called);
          state={...state,called:body.called,remaining:[...pending,...state.remaining],lastBatch:state.lastBatch.filter(label=>accepted.has(label))};
          success="Stopped at the winning call.";
        }
      } catch(error) {
        setStatusMsg("");
        setNeedsReload(!(error instanceof Error && error.name==="LobbyError"));
        setError(error instanceof Error && error.name!=="TimeoutError"?error.message:"Couldn’t confirm the update. Reload calls before continuing.");
        return;
      } finally {mutationInFlight.current=false;setSyncing(false);}
    }
    applyProgress(state);
    const saved=saveCallerStateEverywhere(state);
    setStatusMsg(live?success+" Player cards will update automatically.":
      saved?success:"This browser couldn’t save your progress. Download a backup before leaving.");
  }

  async function endGame() {
    if (!live || !hostKey || cannotDraw || mutationInFlight.current) return;
    const warning = winnerIds.length
      ? "End this game? Its winner and cards stay visible, but you can’t call or start another round with this pack."
      : "End this game without a winner? Its cards stay visible, but you can’t restart this pack.";
    if (!window.confirm(warning)) return;
    mutationInFlight.current=true;
    setSyncing(true);
    setError("");
    try {
      const response = await fetch(`/api/packs/${encodeURIComponent(packId)}/calls`, {
        method:"PUT",headers:{"Content-Type":"application/json",Authorization:`Bearer ${hostKey}`},
        body:JSON.stringify({endGame:true,revision:revision.current}),signal:AbortSignal.timeout(10000),
      });
      const result = await response.json();
      if (!response.ok || !result.endedAt) throw new Error(result.error || "Couldn’t confirm the game ended.");
      revision.current=result.revision;
      setEndedAt(result.endedAt);
      setStatusMsg("Game ended. Its original cards and final results are still available.");
    } catch (e) {
      setNeedsReload(true);
      setError(e instanceof Error && e.name !== "TimeoutError" ? e.message : "Couldn’t confirm the game ended. Reload calls.");
    } finally {mutationInFlight.current=false;setSyncing(false);}
  }

  function exportProgress() {
    const state:CallerState={packId,pool:poolItems,remaining,called,lastBatch,savedAt:Date.now()};
    const url=URL.createObjectURL(new Blob([JSON.stringify(state)],{type:"application/json"}));
    const link=document.createElement("a");
    link.href=url;
    link.download=`bingo-progress-${packId}.json`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),10000);
  }

  async function importProgress(file:File) {
    if (file.size>2*1024*1024) {setError("Choose a bingo progress backup smaller than 2 MB.");return;}
    try {
      const state=readProgress(await file.text(),packId);
      if (!state) {setError("This isn’t a valid progress backup for the game you opened.");return;}
      if (called.length && !window.confirm("Replace the calls currently saved on this device?")) return;
      setError("");
      const next={...state,savedAt:Date.now()};
      await saveProgress(next,"Game progress restored.");
    } catch {setError("Couldn’t read that backup. Try the downloaded JSON file.");}
  }

  function handleSavePoolAndReshuffle() {
    setError("");
    if (called.length && !window.confirm("Clear all calls and reshuffle this game?")) return;
    const normalized = uniqCaseSensitive(normalizeLines(poolText));

    if (normalized.length !== poolItems.length || normalized.some(item => !poolItems.includes(item))) {
      setError("The caller pool is locked to the squares actually printed on this pack. Create a new pack to change them.");
      return;
    }

    const thisPackId = packId;
    const shuffled = shuffle(normalized);

    persistPoolOnly(normalized);

    const nextState: CallerState = {
      packId: thisPackId,
      savedAt: Date.now(),
      pool: normalized,
      remaining: shuffled,
      called: [],
      lastBatch: [],
    };

    void saveProgress(nextState,"Caller pool saved and reshuffled.");
  }

  function openConfirmNextDraw() {
    setError("");

    if (poolItems.length < 24) {
      setError("Pool too small. Need at least 24 unique items.");
      return;
    }
    if (remaining.length === 0) {
      setError("No remaining items. Game is exhausted.");
      return;
    }

    const count = Math.min(drawCount, remaining.length);
    const preview = remaining.slice(0, Math.min(count, 12));
    setConfirmCount(count);
    setConfirmPreview(preview);
    setConfirmOpen(true);

    setStatusMsg(`Ready to draw ${count}.`);
  }

  function doNextDrawConfirmed() {
    setConfirmOpen(false);
    if(cannotDraw || winnerIds.length) return;
    setError("");

    const thisPackId = packId;

    const count = Math.min(drawCount, remaining.length);
    const batch = remaining.slice(0, count);
    const nextRemaining = remaining.slice(count);
    const nextCalled = [...called, ...batch];

    const nextState: CallerState = {
      packId: thisPackId,
      savedAt: Date.now(),
      pool: poolItems,
      remaining: nextRemaining,
      called: nextCalled,
      lastBatch: batch,
    };

    void saveProgress(nextState,`Drew ${count}.`);
  }

  function undoLastBatch() {
    setError("");
    if (!lastBatch.length) return;

    const thisPackId = packId;

    const nextCalled = called.slice(0, Math.max(0, called.length - lastBatch.length));
    const nextRemaining = [...lastBatch, ...remaining];

    const nextState: CallerState = {
      packId: thisPackId,
      savedAt: Date.now(),
      pool: poolItems,
      remaining: nextRemaining,
      called: nextCalled,
      lastBatch: [],
    };

    void saveProgress(nextState,"Undid the last batch.");
  }

  function resetGame() {
    setError("");

    const thisPackId = packId;

    if (poolItems.length < 24) {
      setError("Pool too small. Need at least 24 unique items.");
      return;
    }

    if (called.length && !window.confirm("Clear all calls and reshuffle this game?")) return;
    const reshuffled = shuffle(poolItems);

    const nextState: CallerState = {
      packId: thisPackId,
      savedAt: Date.now(),
      pool: poolItems,
      remaining: reshuffled,
      called: [],
      lastBatch: [],
    };

    void saveProgress(nextState,"Game reset and reshuffled.");
  }

  // Clamp only on blur (mobile-friendly)
  function onDrawCountBlur() {
    const n = Number.parseInt(drawCountInput, 10);
    if (!Number.isFinite(n)) {
      setDrawCountInput(live ? "1" : "10");
      return;
    }
    const clamped = Math.max(1, Math.min(50, n));
    setDrawCountInput(String(clamped));
  }

  const winnersHref = `/winners/${encodeURIComponent(packId)}`;
  if (opening || !packId || !poolItems.length || live===null) return (
    <main style={{maxWidth:700,margin:"2rem auto",padding:16,fontFamily:"system-ui"}}>
      <h1>Bingo Caller</h1>
      <a href="/?nosplash=1">Back to Generator</a>
      {opening ? <p role="status">Opening game…</p> : <>
        <p>{error || "Create a card pack first, or enter the ID of an existing game to open it."}</p>
        {error && packId && <button onClick={()=>setRetry(n=>n+1)}>Retry game</button>}
        <form action="/caller">
          <label htmlFor="open-pack">Game ID</label>{" "}
          <input id="open-pack" name="pack" value={packInput} onChange={e=>setPackInput(e.target.value.trim())} placeholder="pack_…" required />{" "}
          <button type="submit">Open game</button>
        </form>
      </>}
    </main>
  );

  return (
    <div
      style={{
        maxWidth: 820,
        margin: "0 auto",
        padding: 16,
        fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, Arial",
      }}
    >
      <div
        style={{
          display: "flex",
          gap: 10,
          alignItems: "center",
          justifyContent: "space-between",
          marginBottom: 12,
        }}
      >
        <h1 style={{ margin: 0, fontSize: 40 }}>Caller</h1>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", justifyContent: "flex-end" }}>
          <a
            href="/?nosplash=1"
            style={{
              padding: "10px 14px",
              borderRadius: 10,
              border: "1px solid #111827",
              background: "white",
              textDecoration: "none",
              color: "#111827",
              display: "inline-block",
            }}
          >
            Back to Generator
          </a>

          <a
            href={winnersHref}
            style={{
              padding: "10px 14px",
              borderRadius: 10,
              border: "1px solid #111827",
              background: "white",
              textDecoration: "none",
              color: "#111827",
              display: "inline-block",
            }}
          >
            Digital Cards &amp; Winners
          </a>
        </div>
      </div>

      <div style={{ fontSize: 12, color: "#6b7280", marginBottom: 12 }}>
        {gameTitle && <strong>{gameTitle} · </strong>}Game ID: <b>{packId}</b>
        <div>Share player links from Digital Cards &amp; Winners. This is the host screen.</div>
        {needsReload && <button type="button" onClick={()=>setRetry(n=>n+1)}>Reload calls</button>}
      </div>

      {endedAt && <section style={{background:"#edf7ee",padding:14,borderRadius:12,marginBottom:16}}>
        <strong>Game ended.</strong> The original card links still open. <a href="/?nosplash=1">Go to generator</a>
      </section>}
      {winnerIds.length>0 && <section role="alert" style={{position:"sticky",top:8,zIndex:5,padding:16,marginBottom:16,borderRadius:14,border:"2px solid #a16207",background:"#fef3c7",color:"#422006",overflowWrap:"anywhere"}}>
        <h2 style={{margin:"0 0 6px"}}>{endedAt ? "Final bingo results" : "BINGO! Calling paused"}</h2>
        <p style={{margin:"0 0 8px"}}>{PATTERNS[pattern]}{called.at(-1)?` • Winning call: ${called.at(-1)}`:""}</p>
        <ul style={{margin:"0 0 8px",paddingLeft:22}}>{winnerIds.map(id=>{
          let name=winnerNames[id];
          if(!name && hostKey && typeof window!=="undefined") {
            try {name=JSON.parse(localStorage.getItem(`grower-bingo:assign:${packId}:${id}`)||"null")?.assignedTo?.trim();} catch {}
          }
          return <li key={id}><strong>{name || "No name assigned"}</strong> <span>(Card {id})</span></li>;
        })}</ul>
        <p style={{margin:0}}>Check card assignments in <a href={winnersHref}>Digital Cards &amp; Winners</a>. {!endedAt && "Open the next round to reuse these cards, or end the game to create a new pack."}</p>
      </section>}
      <div style={{ border: "1px solid #e5e7eb", borderRadius: 12, padding: 16, marginBottom: 16 }}>
        <div style={{ display: "grid", gap: 14 }}>
          {live && <label style={{display:"grid",gap:6,fontWeight:700,maxWidth:300}}>Winning pattern
            <select value={pattern} disabled={!!cannotDraw || called.length>0} onChange={e=>{
              if(!isPattern(e.target.value)) return;
              setError("");
              void saveProgress({packId,pool:poolItems,remaining,called,lastBatch,savedAt:Date.now()},"Winning pattern updated.",e.target.value);
            }} style={{padding:10,maxWidth:"100%"}}>
              {Object.entries(PATTERNS).map(([id,label])=><option key={id} value={id}>{label}</option>)}
            </select>
            <span style={{fontSize:12,fontWeight:400}}>Choose before calling. The pattern locks on the first call.</span>
          </label>}
          <div>
            <div style={{ fontWeight: 700, marginBottom: 6 }}>Draw count (per click)</div>
            <input
              value={drawCountInput}
              onChange={(e) => setDrawCountInput(e.target.value)}
              onBlur={onDrawCountBlur}
              inputMode="numeric"
              placeholder="10"
              style={{
                width: 180,
                padding: 12,
                borderRadius: 10,
                border: "1px solid #d1d5db",
                fontSize: 16,
              }}
            />
            <div style={{ marginTop: 6, fontSize: 12, color: "#6b7280" }}>Min 1, max 50</div>
          </div>

          <div style={{ fontSize: 20, fontWeight: 700 }}>
            Remaining: {remaining.length} | Called: {called.length}
          </div>

          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            <button
              onClick={openConfirmNextDraw}
              disabled={!remaining.length || !!cannotDraw || winnerIds.length>0}
              style={{
                padding: "12px 16px",
                borderRadius: 12,
                border: "1px solid #111827",
                background: "#111827",
                color: "white",
                cursor: "pointer",
                minWidth: 220,
              }}
            >
              Next draw
            </button>

            <button
              onClick={undoLastBatch}
              disabled={!lastBatch.length || !!cannotDraw}
              style={{
                padding: "12px 16px",
                borderRadius: 12,
                border: "1px solid #111827",
                background: !lastBatch.length ? "#9ca3af" : "white",
                cursor: !lastBatch.length ? "not-allowed" : "pointer",
                minWidth: 220,
              }}
            >
              Undo last batch
            </button>

            <button
              onClick={resetGame}
              disabled={!!cannotDraw}
              style={{
                padding: "12px 16px",
                borderRadius: 12,
                border: "1px solid #b91c1c",
                background: "white",
                color: "#b91c1c",
                cursor: "pointer",
                minWidth: 220,
              }}
            >
              {winnerIds.length ? "Open next round" : "Reset game"}
            </button>
            {live && hostKey && !endedAt &&
              <button type="button" onClick={() => void endGame()} disabled={!!cannotDraw}
                style={{padding:"12px 16px",borderRadius:12,border:"1px solid #b91c1c",background:"#fef2f2",color:"#991b1b",fontWeight:700}}>
                End Game
              </button>}
          </div>

          <div style={{ marginTop: 6, fontSize: 12, color: "#6b7280" }}>
            Last saved on this browser: <b>{formatSavedAt(lastSavedAt)}</b>
            <details style={{marginTop:8}}>
              <summary>Move this game to another device</summary>
              {live ? <p>Use your private host link from the Generator on another device. Live calls follow the game automatically.</p> :
                <p>Download the progress file. On the other device, open this same Caller link and import the file.</p>}
              <button type="button" onClick={exportProgress}>Download progress</button>{" "}
              <label>Import progress <input type="file" disabled={!!cannotDraw} accept=".json,application/json" onChange={e=>{
                const file=e.target.files?.[0];e.currentTarget.value="";if(file) void importProgress(file);
              }} /></label>
            </details>
          </div>

          <div style={{ borderTop: "1px solid #e5e7eb", paddingTop: 14 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
              <div>
                <div style={{ fontWeight: 800, fontSize: 18 }}>
                  Caller pool (one per line). Items: {uniqueCount}
                </div>
                <div style={{ fontSize: 12, color: "#6b7280", marginTop: 4 }}>
                  The active draw deck only changes when you save and reshuffle.
                </div>
              </div>

              <button
                onClick={handleSavePoolAndReshuffle}
                disabled={!!cannotDraw}
                style={{
                  padding: "10px 14px",
                  borderRadius: 10,
                  border: "1px solid #111827",
                  background: "white",
                  cursor: "pointer",
                  minWidth: 220,
                }}
              >
                Save pool and reshuffle
              </button>
            </div>

            <textarea
              value={poolText}
              onChange={(e) => setPoolText(e.target.value)}
              rows={10}
              style={{
                marginTop: 10,
                width: "100%",
                borderRadius: 10,
                border: "1px solid #d1d5db",
                padding: 12,
                fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
                fontSize: 14,
              }}
            />

            {statusMsg ? (
              <div style={{ marginTop: 10, border: "1px solid #e5e7eb", borderRadius: 12, padding: 12, background: "#fff" }}>
                {statusMsg}
              </div>
            ) : null}

            {error ? (
              <div style={{ marginTop: 10, color: "#b91c1c", fontWeight: 700 }}>{error}</div>
            ) : null}
          </div>

          <div style={{ borderTop: "1px solid #e5e7eb", paddingTop: 14 }}>
            <div style={{ fontWeight: 800, fontSize: 18, marginBottom: 10 }}>Called items (latest first)</div>
            <div style={{ border: "1px solid #e5e7eb", borderRadius: 12, padding: 12 }}>
              {called.length === 0 ? (
                <div style={{ color: "#6b7280" }}>No calls yet.</div>
              ) : (
                <ol style={{ margin: 0, paddingLeft: 22 }}>
                  {[...called].reverse().map((item, idx) => (
                    <li key={`${item}-${idx}`}>{item}</li>
                  ))}
                </ol>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* confirm modal */}
      {confirmOpen ? (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.35)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
            zIndex: 50,
          }}
        >
          <div style={{ width: "100%", maxWidth: 520, background: "white", borderRadius: 16, padding: 16, border: "1px solid #e5e7eb" }}>
            <div style={{ fontSize: 20, fontWeight: 900, marginBottom: 8 }}>Confirm next draw</div>
            <div style={{ color: "#374151", marginBottom: 12 }}>
              You are about to draw <b>{confirmCount}</b> item{confirmCount === 1 ? "" : "s"}.
              This will be saved under pack <b>{packId}</b>.
            </div>

            {!live && confirmPreview.length ? (
              <div style={{ border: "1px solid #e5e7eb", borderRadius: 12, padding: 12, marginBottom: 12 }}>
                <div style={{ fontWeight: 800, marginBottom: 6 }}>Preview (first up)</div>
                <ol style={{ margin: 0, paddingLeft: 22 }}>
                  {confirmPreview.map((x) => (
                    <li key={x}>{x}</li>
                  ))}
                </ol>
                {confirmCount > confirmPreview.length ? (
                  <div style={{ marginTop: 8, color: "#6b7280", fontSize: 12 }}>
                    Plus {confirmCount - confirmPreview.length} more...
                  </div>
                ) : null}
              </div>
            ) : null}

            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
              <button
                onClick={() => setConfirmOpen(false)}
                style={{ padding: "10px 14px", borderRadius: 10, border: "1px solid #111827", background: "white", cursor: "pointer" }}
              >
                Cancel
              </button>
              <button
                onClick={doNextDrawConfirmed} disabled={!!cannotDraw || winnerIds.length>0}
                style={{ padding: "10px 14px", borderRadius: 10, border: "1px solid #111827", background: "#111827", color: "white", cursor: "pointer" }}
              >
                Draw now
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
      }
