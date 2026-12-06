// app/winners/[packId]/page.tsx
"use client";

import {CardBundles} from "./CardBundles";
import {PlayerRequests} from "./PlayerRequests";
import {hostKeyName,PATTERNS} from "@/lib/liveCalls";
import {useLiveCalls} from "@/lib/useLiveCalls";
import React, { use,useCallback,useEffect, useMemo, useState } from "react";

const CALLER_STATE_KEY = "grower-bingo:callerState:v1";
const LAST_PACK_KEY = "grower-bingo:lastPackId:v1";
const LAST_GENERATED_PACK_KEY = "grower-bingo:lastGeneratedPack:v1";

function packCallerKey(packId: string) {
  return `grower-bingo:callerState:${packId}`;
}

function safeJsonParse<T>(raw: string | null): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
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
  const lp = window.localStorage.getItem(LAST_PACK_KEY) || "";

  // Prefer the last generated pack (fixes "stuck packId" after regenerating)
  const restored = safeJsonParse<any>(
    window.localStorage.getItem(LAST_GENERATED_PACK_KEY)
  );
  const restoredPackId =
    restored?.cardsPack?.packId || restored?.requestKey || "";

  return restoredPackId || lp || "pack_unknown";
}

type BingoCard = {
  id: string;
  grid: string[][];
};

type CardsPack = {
  packId: string;
  createdAt: number;
  title?: string;
  sponsorName?: string;
  cards: BingoCard[];
};

type CallerState = {
  packId: string;
  savedAt: number | null;
  pool: string[];
  remaining: string[];
  called: string[];
  lastBatch: string[];
};

function packStorageKey(packId: string) {
  return `grower-bingo:pack:${packId}`;
}

function loadPackFromLocalStorage(packId: string): CardsPack | null {
  try {
    const raw = window.localStorage.getItem(packStorageKey(packId));
    if (!raw) return null;
    return JSON.parse(raw) as CardsPack;
  } catch {
    return null;
  }
}

function savePackToLocalStorage(packId: string, pack: CardsPack) {
  try {
    window.localStorage.setItem(packStorageKey(packId), JSON.stringify(pack));
  } catch {
    // ignore
  }
}

async function fetchPackFromApi(packId: string): Promise<CardsPack | null> {
  try {
    const key=localStorage.getItem(hostKeyName(packId));
    const res = await fetch(`/api/packs/${encodeURIComponent(packId)}`, {
      headers:key?{Authorization:`Bearer ${key}`}:undefined,
      cache: "no-store",signal:AbortSignal.timeout(12000),
    });
    const data = await res.json();
    if (!data?.ok || !data?.pack) return null;
    return data.pack as CardsPack;
  } catch {
    return null;
  }
}

// Assignment tracking (local only)
type Assignment = {
  assignedTo: string;
  sent: boolean;
  note?: string;
  updatedAt: number;
};

function assignmentKey(packId: string, cardId: string) {
  return `grower-bingo:assign:${packId}:${cardId}`;
}

function loadAssignment(packId: string, cardId: string): Assignment {
  try {
    const raw = window.localStorage.getItem(assignmentKey(packId, cardId));
    if (!raw) return { assignedTo: "", sent: false, note: "", updatedAt: 0 };
    const parsed = JSON.parse(raw) as Partial<Assignment>;
    return {
      assignedTo: String(parsed.assignedTo ?? ""),
      sent: !!parsed.sent,
      note: String(parsed.note ?? ""),
      updatedAt: Number(parsed.updatedAt ?? 0),
    };
  } catch {
    return { assignedTo: "", sent: false, note: "", updatedAt: 0 };
  }
}

function saveAssignment(packId: string, cardId: string, a: Assignment) {
  try {
    window.localStorage.setItem(
      assignmentKey(packId, cardId),
      JSON.stringify(a)
    );
  } catch {
    // ignore
  }
}

function buildCardUrl(origin: string, packId: string, cardId: string) {
  return `${origin}/card/${encodeURIComponent(packId)}/${encodeURIComponent(
    cardId
  )}`;
}

// This is only for the "Expected completion" display you already have.
function computeCalledMatches(card: BingoCard, called: string[]) {
  const size = card.grid.length;
  const center = Math.floor(size / 2);
  const calledSet = new Set(called);
  let hits = 0;

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (r === center && c === center) continue; // center is FREE
      const label = card.grid[r]?.[c] ?? "";
      if (calledSet.has(label)) hits++;
    }
  }
  return hits; // out of 24 for 5x5
}

// Reliable browser download for mobile
function downloadBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 500);
}

async function downloadSingleCardPdf(packId: string, cardId: string) {
  // expects your existing endpoint: POST /api/card-pdf -> application/pdf
  const res = await fetch("/api/card-pdf", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ packId, cardId }),
    signal:AbortSignal.timeout(35000),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(text || `Download failed (${res.status})`);
  }

  const blob = await res.blob();
  const filename = `bingo-${packId}-${cardId}.pdf`;
  downloadBlob(filename, blob);
}

export default function WinnersPage({
  params,
}: {
  params: Promise<{ packId: string }>;
}) {
  const route=use(params);
  const [hostKey,setHostKey]=useState("");
  const live=useLiveCalls(route.packId,hostKey);
  const synced=live.status==="connected" || (live.status==="reconnecting" && live.called.length>0);
  const [syncedNames,setSyncedNames]=useState<Record<string,string>>({});
  const [savingName,setSavingName]=useState("");
  const [nameStatus,setNameStatus]=useState("");
  const [origin, setOrigin] = useState<string>("");
  const [packId, setPackId] = useState<string>("");
  const [pack, setPack] = useState<CardsPack | null>(null);

  const [loading,setLoading]=useState(true);
  const [retry,setRetry]=useState(0);
  const [callerState, setCallerState] = useState<CallerState | null>(null);

  // copy box state
  const [activeCopyCardId, setActiveCopyCardId] = useState<string>("");
  const [activeCopyUrl, setActiveCopyUrl] = useState<string>("");

  // assignment state map (in-memory) for fast UI
  const [assignments, setAssignments] = useState<Record<string, Assignment>>(
    {}
  );

  const [downloadingCardId, setDownloadingCardId] = useState<string>("");
  const [downloadError, setDownloadError] = useState<string>("");

  useEffect(() => {
    try {
      setOrigin(window.location.origin);
    } catch {
      setOrigin("");
    }
  }, []);

  // load pack + caller state
  useEffect(() => {
    const pId = String(route.packId || "").trim() || resolveBestPackId();
    setPackId(pId);

    setLoading(true);
    let active=true;
    function syncCalls() {
      const byPack=safeJsonParse<CallerState>(localStorage.getItem(packCallerKey(pId)));
      const global=safeJsonParse<CallerState>(localStorage.getItem(CALLER_STATE_KEY));
      setCallerState(byPack?.packId===pId?byPack:global?.packId===pId?global:null);
    }
    syncCalls();
    window.addEventListener("storage",syncCalls);
    window.addEventListener("focus",syncCalls);
    const stop=()=>{active=false;window.removeEventListener("storage",syncCalls);window.removeEventListener("focus",syncCalls);};

    // Pack: try localStorage first, then API fallback
    const local = loadPackFromLocalStorage(pId);
    if (local) {
      setPack(local);

      const next: Record<string, Assignment> = {};
      for (const c of local.cards || []) next[c.id] = loadAssignment(pId, c.id);
      setAssignments(next);
      setLoading(false);
      return stop;
    }

    (async () => {
      const remote = await fetchPackFromApi(pId);
      if (!active) return;
      if (remote) {
        setPack(remote);
        savePackToLocalStorage(pId, remote);

        const next: Record<string, Assignment> = {};
        for (const c of remote.cards || [])
          next[c.id] = loadAssignment(pId, c.id);
        setAssignments(next);
      } else {
        setPack(null);
        setAssignments({});
      }
      setLoading(false);
    })();
    return stop;
  }, [route.packId,retry]);

  useEffect(()=>{
    setSyncedNames({});
    try{setHostKey(localStorage.getItem(hostKeyName(route.packId))||"");}catch{setHostKey("");}
  },[route.packId]);

  const refreshNames=useCallback(()=>{
    if(!hostKey||!packId) return;
    void fetch(`/api/packs/${encodeURIComponent(packId)}/assignments`,{
      headers:{Authorization:`Bearer ${hostKey}`},cache:"no-store",signal:AbortSignal.timeout(8000),
    }).then(async response=>{
      if(!response.ok) return;
      const {names}=await response.json();
      setSyncedNames(names||{});
    }).catch(()=>{});
  },[packId,hostKey]);
  useEffect(()=>{refreshNames();},[refreshNames]);

  async function publishName(cardId:string,name:string){
    setSavingName(cardId);setNameStatus("");
    try{
      const response=await fetch(`/api/packs/${encodeURIComponent(packId)}/assignments`,{
        method:"PATCH",headers:{Authorization:`Bearer ${hostKey}`,"Content-Type":"application/json"},
        body:JSON.stringify({cardId,name}),signal:AbortSignal.timeout(8000),
      });
      const data=await response.json();
      if(!response.ok) throw Error(data.error||"Couldn’t save nickname.");
      setSyncedNames(prev=>({...prev,[cardId]:data.name}));
      updateAssignment(cardId,{assignedTo:data.name});
      setNameStatus(data.name?`Saved ${data.name} for card ${cardId}.`:"Cleared the nickname.");
    }catch(e){setNameStatus(e instanceof Error?e.message:"Couldn’t save nickname.");}
    finally{setSavingName("");}
  }

  const title = pack?.title || "Harvest Heroes Bingo";
  const sponsorName = pack?.sponsorName || "Joe’s Grows";

  const called = synced ? live.called : callerState?.called || [];
  const remaining = callerState?.remaining || [];
  const roundWins=live.roundWins || [];
  const numberedCards=new Map<string,number>();
  roundWins.forEach((round,index)=>round.winners.forEach(winner=>numberedCards.set(winner.cardId,index+1)));
  const hasOlderWins=live.retiredIds.some(id=>!numberedCards.has(id));
  const savedAt = callerState?.savedAt ?? null;

  const rows = useMemo(() => {
    const cards = pack?.cards || [];
    return cards.map((card) => {
      const hits = computeCalledMatches(card, called);
      return { card, hits };
    });
  }, [pack, called]);

  const completedCount = useMemo(() => {
    return rows.filter((r) => r.hits >= 24 && !live.retiredIds.includes(r.card.id) && (!live.bundleCardIds || live.bundleCardIds.includes(r.card.id))).length;
  }, [rows,live.retiredIds,live.bundleCardIds]);

  async function copyText(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  }

  function handleShowAndCopyLink(cardId: string) {
    const o = origin || "https://grower-bingo-generator.vercel.app";
    const url = buildCardUrl(o, packId, cardId);

    setActiveCopyCardId(cardId);
    setActiveCopyUrl(url);

    copyText(url);
  }

  function updateAssignment(cardId: string, patch: Partial<Assignment>) {
    setAssignments((prev) => {
      const current = prev[cardId] || {
        assignedTo: "",
        sent: false,
        note: "",
        updatedAt: 0,
      };
      const next: Assignment = {
        assignedTo:
          typeof patch.assignedTo === "string"
            ? patch.assignedTo
            : current.assignedTo,
        sent: typeof patch.sent === "boolean" ? patch.sent : current.sent,
        note: typeof patch.note === "string" ? patch.note : current.note,
        updatedAt: Date.now(),
      };

      saveAssignment(packId, cardId, next);
      return { ...prev, [cardId]: next };
    });
  }

  if (!pack) return <main style={{padding:20,fontFamily:"system-ui"}}>
    <h1>Winners</h1>
    <p role="status">{loading ? "Loading the game…" : "Couldn’t load this game. Check the link or try again."}</p>
    {!loading && <button type="button" onClick={()=>setRetry(n=>n+1)}>Retry game</button>}{" "}
    <a href="/?nosplash=1">Back to Generator</a>
  </main>;

  return (
    <div
      style={{
        maxWidth: 980,
        margin: "0 auto",
        padding: 16,
        fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, Arial",
      }}
    >
      {hostKey && <CardBundles packId={packId} hostKey={hostKey} onChange={refreshNames}/>}
      {hostKey && <details>
        <summary>Shared lobby (optional)</summary>
        <PlayerRequests packId={packId} hostKey={hostKey} onChange={refreshNames}/>
      </details>}
      {hostKey && <p>Use a game nickname for each manually shared card. Tap <strong>Save name</strong> so Joe and the players can see that nickname if the card wins.</p>}
      {nameStatus && <p role="status">{nameStatus}</p>}
      <div
        style={{
          display: "flex",
          gap: 10,
          justifyContent: "space-between",
          alignItems: "flex-start",
          flexWrap: "wrap",
        }}
      >
        <div>
          <h1 style={{ marginTop: 0, marginBottom: 8 }}>Digital Cards &amp; Winners</h1>
          <div style={{ color: "#6b7280", fontSize: 13 }}>
            Game ID: <b>{packId}</b> | Calls:{" "}
            <b>{synced ? "Live game" : callerState ? "Loaded on this browser" : "None saved on this browser"}</b> | Called: <b>{called.length}</b>
            {!synced && <> | Saved: <b>{formatSavedAt(savedAt)}</b> | Remaining: <b>{remaining.length}</b></>}
          </div>
        </div>

        <div
          style={{
            display: "flex",
            gap: 10,
            flexWrap: "wrap",
            justifyContent: "flex-end",
          }}
        >
          <a
            href={`/caller?pack=${encodeURIComponent(packId)}`}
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
            Back to Caller
          </a>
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
        </div>
      </div>

      <div
        style={{
          marginTop: 14,
          border: "1px solid #e5e7eb",
          borderRadius: 14,
          padding: 14,
        }}
      >
        <div style={{ fontSize: 26, fontWeight: 900, marginBottom: 4 }}>
          {title}
        </div>
        <div style={{ fontSize: 18, color: "#6b7280" }}>
          Sponsor: {sponsorName}
        </div>
      </div>

      <div
        style={{
          marginTop: 12,
          border: "1px solid #e5e7eb",
          borderRadius: 14,
          padding: 14,
        }}
      >
        <div style={{ fontSize: 18, fontWeight: 900, marginBottom: 6 }}>
          Completion summary
        </div>
        <div style={{ fontSize: 18 }}>
          Cards complete: <b>{completedCount}</b> / <b>{rows.length}</b>
        </div>
      </div>

          {live.roundWins !== null && <section aria-label="Round winners" style={{margin:"12px 0",padding:12,background:"#eef6ef",borderRadius:10,overflowWrap:"anywhere"}}>
            <strong>Round winners</strong>
            {hasOlderWins && <p>Some wins happened before round order was recorded. Those cards are still marked in the list below.</p>}
            {roundWins.length>0 && <ol style={{margin:"8px 0",paddingLeft:22}}>
              {roundWins.map((round,index)=><li key={index} aria-label={`${hasOlderWins?"Recorded round":"Round"} ${index+1}`} style={{marginBottom:8}}>
                <b>{hasOlderWins?"Recorded round":"Round"} {index+1}{round.winners.length>1?" (tie)":""}</b>
                <ul style={{paddingLeft:19}}>{round.winners.map(w=><li key={w.cardId}>
                  {w.name ? <>{w.name} · </> : null}<a href={`/card/${encodeURIComponent(packId || route.packId)}/${encodeURIComponent(w.cardId)}`}>Card {w.cardId}</a>
                </li>)}</ul>
              </li>)}
            </ol>}
            {!live.endedAt && <p style={{marginBottom:0,fontSize:13}}>A winner is recorded when you open the next round or end the game.</p>}
            {live.endedAt && !roundWins.length && <p style={{marginBottom:0}}>No round order was recorded for this game. See the cards below for any known winners.</p>}
          </section>}
      {/* Copy box */}
      {activeCopyUrl ? (
        <div
          style={{
            marginTop: 12,
            border: "1px solid #e5e7eb",
            borderRadius: 14,
            padding: 14,
          }}
        >
          <div style={{ fontWeight: 900, marginBottom: 8 }}>
            Digital card link (copy + send)
          </div>
          <div style={{ fontSize: 13, color: "#6b7280", marginBottom: 8 }}>
            Card: <b>{activeCopyCardId}</b>
          </div>
          <textarea
            value={activeCopyUrl}
            readOnly
            rows={2}
            style={{
              width: "100%",
              borderRadius: 10,
              border: "1px solid #d1d5db",
              padding: 12,
              fontFamily:
                "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
              fontSize: 14,
            }}
          />
          <div style={{ display: "flex", gap: 10, marginTop: 10, flexWrap: "wrap" }}>
            <button
              onClick={() => copyText(activeCopyUrl)}
              style={{
                padding: "10px 14px",
                borderRadius: 10,
                border: "1px solid #111827",
                background: "#111827",
                color: "white",
                cursor: "pointer",
              }}
            >
              Copy link
            </button>

            <a
              href={activeCopyUrl}
              target="_blank"
              rel="noreferrer"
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
              Open
            </a>

            <button
              onClick={() => {
                setActiveCopyCardId("");
                setActiveCopyUrl("");
              }}
              style={{
                padding: "10px 14px",
                borderRadius: 10,
                border: "1px solid #111827",
                background: "white",
                cursor: "pointer",
              }}
            >
              Clear
            </button>
          </div>
        </div>
      ) : null}

      {/* Download errors */}
      {downloadError ? (
        <div
          style={{
            marginTop: 12,
            border: "1px solid #fecaca",
            background: "#fff1f2",
            borderRadius: 14,
            padding: 14,
            color: "#991b1b",
          }}
        >
          <b>PDF download error:</b> {downloadError}
        </div>
      ) : null}

      <div
        style={{
          marginTop: 12,
          border: "1px solid #e5e7eb",
          borderRadius: 14,
          padding: 14,
        }}
      >
        <div style={{ fontSize: 18, fontWeight: 900, marginBottom: 10 }}>
          Should-have-won timeline
        </div>

        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr>
                <th
                  style={{
                    textAlign: "left",
                    padding: 10,
                    borderBottom: "1px solid #e5e7eb",
                  }}
                >
                  Card ID
                </th>
                <th
                  style={{
                    textAlign: "left",
                    padding: 10,
                    borderBottom: "1px solid #e5e7eb",
                  }}
                >
                  Expected completion
                </th>
                <th
                  style={{
                    textAlign: "left",
                    padding: 10,
                    borderBottom: "1px solid #e5e7eb",
                  }}
                >
                  Digital link
                </th>
                <th
                  style={{
                    textAlign: "left",
                    padding: 10,
                    borderBottom: "1px solid #e5e7eb",
                  }}
                >
                  Assignment
                </th>
                <th
                  style={{
                    textAlign: "left",
                    padding: 10,
                    borderBottom: "1px solid #e5e7eb",
                  }}
                >
                  Single card PDF
                </th>
              </tr>
            </thead>

            <tbody>
              {rows.map(({ card, hits }) => {
                const a = assignments[card.id] || {
                  assignedTo: "",
                  sent: false,
                  note: "",
                  updatedAt: 0,
                };
                const doneText =
                  live.bundleCardIds && !live.bundleCardIds.includes(card.id) ? "Not issued (ineligible)" :
                  live.retiredIds.includes(card.id) ?
                    (numberedCards.has(card.id) ? `Won ${hasOlderWins ? "recorded round" : "Round"} ${numberedCards.get(card.id)} (out)` : "Won an earlier round (out)") :
                  live.winnerIds.includes(card.id) ? `${PATTERNS[live.pattern]} winner` :
                  hits >= 24 ? "Complete (24/24)" : `Not complete yet (${hits}/24)`;

                const isDownloading = downloadingCardId === card.id;

                return (
                  <tr key={card.id}>
                    <td
                      style={{
                        padding: 10,
                        borderBottom: "1px solid #f3f4f6",
                        fontWeight: 800,
                      }}
                    >
                      {card.id}
                    </td>

                    <td style={{ padding: 10, borderBottom: "1px solid #f3f4f6" }}>
                      {doneText}
                    </td>

                    <td style={{ padding: 10, borderBottom: "1px solid #f3f4f6" }}>
                      <button
                        onClick={() => handleShowAndCopyLink(card.id)}
                        style={{
                          padding: "10px 14px",
                          borderRadius: 10,
                          border: "1px solid #111827",
                          background: "white",
                          cursor: "pointer",
                          minWidth: 170,
                        }}
                      >
                        Copy link
                      </button>
                    </td>

                    <td style={{ padding: 10, borderBottom: "1px solid #f3f4f6" }}>
                      <div style={{ display: "grid", gap: 8 }}>
                        <input
                          value={a.updatedAt ? a.assignedTo : syncedNames[card.id] || a.assignedTo}
                          maxLength={64}
                          aria-label={`Nickname for card ${card.id}`}
                          onChange={(e) =>
                            updateAssignment(card.id, { assignedTo: e.target.value })
                          }
                          placeholder="Assigned to (name)"
                          style={{
                            width: 220,
                            padding: 10,
                            borderRadius: 10,
                            border: "1px solid #d1d5db",
                            fontSize: 14,
                          }}
                        />

                        {hostKey && <button type="button" disabled={!!savingName || called.length>0} onClick={()=>void publishName(card.id,a.updatedAt ? a.assignedTo : syncedNames[card.id] || a.assignedTo)}>
                          {savingName===card.id?"Saving…":"Save name"}
                        </button>}
                        <label
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 8,
                            fontSize: 14,
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={a.sent}
                            onChange={(e) =>
                              updateAssignment(card.id, { sent: e.target.checked })
                            }
                          />
                          Sent
                        </label>
                      </div>
                    </td>

                    <td style={{ padding: 10, borderBottom: "1px solid #f3f4f6" }}>
                      <button
                        onClick={async () => {
                          setDownloadError("");
                          setDownloadingCardId(card.id);
                          try {
                            await downloadSingleCardPdf(packId, card.id);
                          } catch (e: any) {
                            setDownloadError(e?.message || "Download failed.");
                          } finally {
                            setDownloadingCardId("");
                          }
                        }}
                        disabled={isDownloading}
                        style={{
                          padding: "10px 14px",
                          borderRadius: 10,
                          border: "1px solid #111827",
                          background: isDownloading ? "#e5e7eb" : "white",
                          color: "#111827",
                          cursor: isDownloading ? "not-allowed" : "pointer",
                          minWidth: 140,
                        }}
                      >
                        {isDownloading ? "Downloading…" : "Download PDF"}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div style={{ marginTop: 10, color: "#6b7280", fontSize: 13 }}>
          Completion is computed from official calls only (blackout). Center is treated as FREE.
        </div>
      </div>
    </div>
  );
}
