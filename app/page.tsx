// app/page.tsx
"use client";

import {DEFAULT_TIE_NOTICE,TIE_NOTICE_LIMIT} from "@/lib/tieNotice";
import {hostKeyName} from "@/lib/liveCalls";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {canCreateDifferentGame, MAX_CARDS_PER_PACK, PACK_HISTORY_KEY, parseCardQuantity, recordSavedGames, type SavedGame} from "@/lib/packSafety";
import {downloadBlob} from "@/lib/download";
import { downloadSingleCardPdf as downloadOneCard } from "@/lib/downloadSingleCard";

type CardsPack = {
  packId: string;
  createdAt: number;
  title?: string;
  sponsorName?: string;
  tieNotice?:string;
  bannerImageUrl?: string;
  hasCustomBanner?: boolean;
  sponsorLogoUrl?: string;
  cards: { id: string; grid: string[][] }[];
};

type GeneratedPack = {
  pdfBase64?: string;
  csv: string;
  createdAt: number;
  requestKey: string;
  usedItems?: string[];
  cardsPack?: CardsPack;
};

function savedGame(pack: GeneratedPack | null): SavedGame | null {
  if (!pack?.cardsPack?.packId) return null;
  return { id: pack.cardsPack.packId, title: pack.cardsPack.title || "Harvest Heroes Bingo",
    count: pack.cardsPack.cards.length, createdAt: pack.createdAt };
}

const SHARED_POOL_KEY = "grower-bingo:pool:v1";
const LAST_GENERATED_PACK_KEY = "grower-bingo:lastGeneratedPack:v1";
const LAST_PACK_KEY = "grower-bingo:lastPackId:v1";

// Splash
// NOTE: We no longer use SPLASH_DISMISSED_KEY for behavior.
// Splash now shows on EVERY open/refresh. Optional skip: ?nosplash=1
const SPLASH_DISMISSED_KEY = "grower-bingo:splashDismissed:v1";
const SPLASH_IMAGE_SRC = "/splash/harvest-heroes-bingo.png";

/**
 * Short, obvious, caller-friendly.
 * Rules:
 * - Keep universal grow abbreviations (pH/EC/VPD/LED/IPM/LST/SCROG/DWC).
 * - Use Def format for deficiencies (Cal Def, Mag Def, etc.). No element symbols.
 * - Prefer 1–2 words (3 max).
 * - Keep labels icon-friendly and consistent.
 */
const DEFAULT_ITEMS = `Trellis net
Lollipop
Defoliate
Stretch week
Dryback
Runoff EC
VPD off
Heat stress
Light burn
Foxtails
Amber trichomes
Cloudy trichomes
Clear trichomes
Flush debate
Fire genetics
Stunted growth
Cal-Mag
pH swing
pH up
pH down
EC up
EC down
Overwatered
Underwatered
Powdery mildew
Fungus gnats
Bud rot
Nute lockout
Photos
Taco leaves
Leaf claw
Tip burn
Nitro tox
Chlorosis
Sugar curl

Cal Def
Mag Def
Iron Def
Potassium Def
Phosphorus Def
Sulfur Def
Zinc Def
Manganese Def
Boron Def
Copper Def
Moly Def

Root rot
Slime roots
Brown roots
White roots
Pythium
Algae bloom
Biofilm
Salt buildup

Light leak
Timer fail
Pump fail
Air pump fail
Airstone clog
Low oxygen
Water temp high
Water temp low
Drain clog
Overflow scare

Res top-off
Res change
Soil grow
Aircube
Bubble bucket

Beneficials
H2O2 debate
Silica added
PK boost
KoolBloom week

Mycorrhizae
Trichoderma
Bacillus
Compost tea
Molasses
Yucca
Aloe
Kelp
Neem oil
Fish hydro
Humic acid
Fulvic acid
Biochar
Rock dust

Castings
Worm bin
Red wigglers
Worm tea

Living soil
No till
Cover crop
Top dress
Amendments
Aeration
Perlite
Pumice
Rice hulls
Peat moss
Coco coir

DWC
Reservoir
Recirc
Top feed
Drip line
Air stone
Air line
Check valve
Water chiller
Water heater
RO water
Tap water
pH meter
EC meter
Calibration

IPM spray
Spinosad talk
Sticky traps
BTI dunks
Nematodes
Predator mites
Ladybugs

Transition
Week 3 frost
Week 6 swell
Flower fade
LST
Supercrop
SCROG
Stake support
Bud stack
Popcorn buds
Larf cleanup
Calyx swell
White pistils
Orange pistils

Loupe check
Scope pics
Bananas spotted
Herm confirmed
Seed found

Bud wash
Dry trim
Wet trim
Jar burp
Grove bags
Hay smell
Terp pop
Odor control
Carbon swap`;

// Upgrade the old built-in pool without overwriting a custom draft.
const RETIRED_DEFAULT_LABELS = new Set(["Deep Water","Water change","Leaf strip","Neem debate","Nanner panic","Worms","Vermicompost","Herm watch"]);
function restoreWordPool(saved: string): string {
  const lines = normalizeLines(saved);
  const retired = lines.filter(label => RETIRED_DEFAULT_LABELS.has(label));
  if (new Set(retired).size !== RETIRED_DEFAULT_LABELS.size || retired.length !== RETIRED_DEFAULT_LABELS.size) return saved;
  const remaining = lines.filter(label => !RETIRED_DEFAULT_LABELS.has(label));
  return remaining.join("\n") === normalizeLines(DEFAULT_ITEMS).join("\n") ? DEFAULT_ITEMS : saved;
}

// ---------- existing code below (unchanged) ----------

function normalizeLines(text: string): string[] {
  return text
    .split(/\r?\n/g)
    .map((s) => s.trim())
    .filter(Boolean);
}

function safeFileName(s: string) {
  const out = (s || "").replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "_");
  return out || "bingo-pack";
}

function downloadBase64Pdf(filename: string, base64: string) {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const blob = new Blob([bytes], { type: "application/pdf" });

  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();

  setTimeout(() => {
    try {
      URL.revokeObjectURL(url);
    } catch {}
  }, 1500);
}

function downloadTextFile(
  filename: string,
  text: string,
  mime = "text/plain;charset=utf-8"
) {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => {
    try {
      URL.revokeObjectURL(url);
    } catch {}
  }, 1500);
}

function downloadJsonFile(filename: string, obj: unknown) {
  const text = JSON.stringify(obj, null, 2);
  downloadTextFile(filename, text, "application/json;charset=utf-8");
}

function syncPackToLocalStorage(restored: GeneratedPack) {
  try {
    const packId = restored?.cardsPack?.packId || restored?.requestKey;
    if (!packId) return;

    // This is the key Caller/Winners rely on
    window.localStorage.setItem(LAST_PACK_KEY, packId);

    // Store pack detail for winners page use (if you do)
    if (restored.cardsPack?.cards?.length) {
      const storedPack = {
        ...restored.cardsPack,
        weeklyPool:
          Array.isArray(restored.usedItems) && restored.usedItems.length
            ? restored.usedItems
            : [],
        usedItems: Array.isArray(restored.usedItems) ? restored.usedItems : [],
      };
      window.localStorage.setItem(
        `grower-bingo:pack:${packId}`,
        JSON.stringify(storedPack)
      );
    }

    // Option B sync: caller pool becomes usedItems (actual squares on cards)
    if (Array.isArray(restored.usedItems) && restored.usedItems.length) {
      window.localStorage.setItem(SHARED_POOL_KEY, restored.usedItems.join("\n"));
    }
  } catch {
    // ignore
  }
}

const secondaryAction: React.CSSProperties = {
  display:"inline-flex",alignItems:"center",minHeight:44,padding:"8px 12px",borderRadius:10,
  border:"1px solid #cbd5e1",background:"white",color:"#111827",textDecoration:"none",fontWeight:600,
};
const primaryLink: React.CSSProperties = {...secondaryAction,background:"#111827",color:"white",borderColor:"#111827"};
const summaryStyle: React.CSSProperties = {cursor:"pointer",fontWeight:650,padding:"8px 0"};
const toolGroup: React.CSSProperties = {display:"flex",gap:8,flexWrap:"wrap",marginTop:10};

export default function Page() {
  const [title, setTitle] = useState("Harvest Heroes Bingo");
  const [tieNotice,setTieNotice]=useState("");
  const [sponsorName, setSponsorName] = useState("Joe’s Grows");

  // Locked default banner path
  const [bannerImageUrl, setBannerImageUrl] = useState("/banners/current.png");

  const [bannerUpload,setBannerUpload]=useState("");
  const [bannerFile,setBannerFile]=useState("");
  const [bannerBusy,setBannerBusy]=useState(false);
  const [pdfBusy,setPdfBusy]=useState(false);
  const [draftReady,setDraftReady]=useState(false);
  const [shareStatus,setShareStatus]=useState("");
  const [sponsorLogoUrl, setSponsorLogoUrl] = useState("");
  const [qtyInput, setQtyInput] = useState("25");
  const [itemsText, setItemsText] = useState(DEFAULT_ITEMS);

  const [checkingGame,setCheckingGame] = useState(false);
  const [gameToEnd,setGameToEnd] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [pack, setPack] = useState<GeneratedPack | null>(null);
  const [error, setError] = useState<string>("");
  const [info, setInfo] = useState<string>("");

  const [history, setHistory] = useState<SavedGame[]>([]);
  const [removedGame,setRemovedGame]=useState<SavedGame|null>(null);
  const [historyMessage,setHistoryMessage]=useState("");
  const [confirmation, setConfirmation] = useState<{ game: SavedGame; quantity: number; step: 1 | 2 } | null>(null);
  const [confirmationText, setConfirmationText] = useState("");
  const confirmDialog = useRef<HTMLDialogElement>(null);
  const generationInFlight = useRef(false);
  const parsedQuantity = parseCardQuantity(qtyInput);
  const pastGames = history.filter(game => game.id !== pack?.requestKey);

  function rememberGames(...games: (SavedGame | null)[]) {
    try {
      const updated = recordSavedGames(localStorage.getItem(PACK_HISTORY_KEY), ...games);
      setHistory(updated);
      localStorage.setItem(PACK_HISTORY_KEY, JSON.stringify(updated));
    } catch {
      setHistory(previous => recordSavedGames(JSON.stringify(previous), ...games));
    }
  }

  function currentSavedGame() {
    try {
      const latest = savedGame(JSON.parse(localStorage.getItem(LAST_GENERATED_PACK_KEY) || "null"));
      if (latest) return latest;
    } catch {}
    return savedGame(pack);
  }

  function removeFromHistory(game: SavedGame) {
    if (currentSavedGame()?.id === game.id) {
      setHistoryMessage("The current game can’t be removed from Previous games.");
      return;
    }
    if (!window.confirm(`Remove “${game.title}” from Previous games on this browser? Existing card links will still work.`)) return;
    try {
      const updated=recordSavedGames(localStorage.getItem(PACK_HISTORY_KEY)).filter(entry=>entry.id!==game.id);
      localStorage.setItem(PACK_HISTORY_KEY,JSON.stringify(updated));
      setHistory(updated);
      setRemovedGame(game);
      setHistoryMessage(`Removed “${game.title}” from Previous games.`);
    } catch {
      setHistoryMessage("Couldn’t update this browser’s history. Nothing was removed.");
    }
  }

  function undoRemoveFromHistory() {
    if (!removedGame) return;
    try {
      const restored=recordSavedGames(localStorage.getItem(PACK_HISTORY_KEY),removedGame);
      localStorage.setItem(PACK_HISTORY_KEY,JSON.stringify(restored));
      setHistory(restored);
      setHistoryMessage(`Restored “${removedGame.title}” to Previous games.`);
      setRemovedGame(null);
    } catch {
      setHistoryMessage("Couldn’t restore the history entry. Try again.");
    }
  }

  function closeConfirmation() {
    confirmDialog.current?.close();
    setConfirmation(null);
    setConfirmationText("");
  }

  useEffect(() => {
    if (confirmation && !confirmDialog.current?.open) confirmDialog.current?.showModal();
  }, [confirmation]);

  // single-card picker UI
  const [singleOpen, setSingleOpen] = useState(false);
  const [singleCardId, setSingleCardId] = useState<string>("");
  const [isSingleDownloading, setIsSingleDownloading] = useState(false);

  // Splash UI
  const [showSplash, setShowSplash] = useState(false);

  const poolLines = useMemo(() => normalizeLines(itemsText), [itemsText]);
  const poolCount = poolLines.length;

  // ✅ Splash: ALWAYS show on open/refresh.
  // Optional skip: add ?nosplash=1 to the URL.
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const skip = params.get("nosplash") === "1";
      setShowSplash(!skip && !sessionStorage.getItem(SPLASH_DISMISSED_KEY));
    } catch {
      setShowSplash(true);
    }
  }, []);

  function dismissSplash() {
    try {sessionStorage.setItem(SPLASH_DISMISSED_KEY,"1");} catch {}
    setShowSplash(false);
    // keep them at the top of the generator UI
    try {
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {}
  }

  // Restore last generated pack AND re-sync lastPackId so Caller/Winners follow it
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(LAST_GENERATED_PACK_KEY);
      const restored = JSON.parse(raw || "null") as GeneratedPack | null;
      rememberGames(savedGame(restored));
      if (restored?.requestKey && restored?.cardsPack?.cards?.length) {
        setPack(restored);
        syncPackToLocalStorage(restored);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(()=>{
    try {
      const draft=JSON.parse(localStorage.getItem("grower-bingo:host-draft") || "{}");
      if(typeof draft.title==="string") setTitle(draft.title);
      if(typeof draft.sponsorName==="string") setSponsorName(draft.sponsorName);
      if(typeof draft.bannerImageUrl==="string") setBannerImageUrl(draft.bannerImageUrl);
      if(typeof draft.sponsorLogoUrl==="string") setSponsorLogoUrl(draft.sponsorLogoUrl);
      if(typeof draft.qtyInput==="string") setQtyInput(draft.qtyInput);
      if(typeof draft.tieNotice==="string") setTieNotice(draft.tieNotice.slice(0,TIE_NOTICE_LIMIT));
      if(typeof draft.itemsText==="string") setItemsText(restoreWordPool(draft.itemsText));
    } catch {}
    setDraftReady(true);
  },[]);
  useEffect(()=>{
    if(!draftReady) return;
    try {localStorage.setItem("grower-bingo:host-draft",JSON.stringify({title,sponsorName,bannerImageUrl,sponsorLogoUrl,qtyInput,itemsText,tieNotice}));} catch {}
  },[draftReady,title,sponsorName,bannerImageUrl,sponsorLogoUrl,qtyInput,itemsText,tieNotice]);

  async function loadBannerFile(file:File) {
    setError("");
    setBannerBusy(true);
    try {
      if(file.size>12*1024*1024 || !["image/jpeg","image/png","image/webp"].includes(file.type))
        throw new Error("Choose a JPEG, PNG, or WebP image under 12 MB.");
      const bitmap=await createImageBitmap(file);
      try {
        const canvas=document.createElement("canvas");
        const ratio=Math.min(1,1200/Math.max(bitmap.width,bitmap.height));
        canvas.width=Math.max(1,Math.round(bitmap.width*ratio));
        canvas.height=Math.max(1,Math.round(bitmap.height*ratio));
        const context=canvas.getContext("2d");
        if(!context) throw new Error("Image conversion is unavailable in this browser.");
        context.fillStyle="#ffffff";
        context.fillRect(0,0,canvas.width,canvas.height);
        context.drawImage(bitmap,0,0,canvas.width,canvas.height);
        const banner=[.84,.7,.55,.4].map(quality=>canvas.toDataURL("image/jpeg",quality))
          .find(value=>value.length<=280000);
        if(!banner) throw new Error("That banner is still too large. Try a smaller image.");
        setBannerUpload(banner);setBannerFile(file.name);
      } finally {bitmap.close();}
    } catch(e) {setError(e instanceof Error?e.message:"Couldn’t read the banner.");}
    finally {setBannerBusy(false);}
  }

  function loadDefaults() {
    setItemsText(DEFAULT_ITEMS);
    setError("");
    setInfo("");
  }

  function requestGeneration() {
    if (generationInFlight.current || !draftReady) return;
    setError("");
    setInfo("");
    setGameToEnd("");
    if (parsedQuantity === null) {
      setError(`Enter a whole number from 1 to ${MAX_CARDS_PER_PACK}.`);
      return;
    }
    if (poolLines.length < 24) {
      setError(`Pool too small. Need at least 24 items. You have ${poolLines.length}.`);
      return;
    }
    const current = currentSavedGame();
    if (current) {
      setConfirmationText("");
      void checkThenConfirm(current, parsedQuantity);
    } else {
      void generatePack(parsedQuantity);
    }
  }

  async function checkThenConfirm(game: SavedGame, quantity: number) {
    if (generationInFlight.current) return;
    generationInFlight.current = true;
    setCheckingGame(true);
    try {
      const response = await fetch(`/api/packs/${encodeURIComponent(game.id)}/calls?fresh=1`, {cache:"no-store",signal:AbortSignal.timeout(10000)});
      if (!response.ok) throw new Error();
      const status = await response.json();
      if (status.enabled && !status.endedAt) {
        setGameToEnd(game.id);
        setError("End the current game in Caller before making a new pack. To reuse these cards, open the next round in Caller.");
        return;
      }
      setGameToEnd("");
      setConfirmationText("");
      setConfirmation({game, quantity, step: 1});
    } catch {
      setError("Couldn’t check whether the current game has ended. Try again.");
    } finally {
      generationInFlight.current = false;
      setCheckingGame(false);
    }
  }

  async function generatePack(qty: number, confirmedId = "", phrase = "") {
    if (generationInFlight.current) return;
    const current = currentSavedGame();
    if (!canCreateDifferentGame(current?.id || "", confirmedId, phrase)) {
      if (current) await checkThenConfirm(current, qty);
      return;
    }
    generationInFlight.current = true;
    closeConfirmation();
    rememberGames(current);
    setIsGenerating(true);
    setError("");
    setInfo("");
    try {
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          sponsorName,
          bannerImageUrl,
          bannerUpload:bannerUpload || undefined,
          deferPdf:true,
          sponsorLogoUrl,
          qty,
          tieNotice,
          previousGameId: current?.id,
          items: poolLines,
        }),
        signal:AbortSignal.timeout(25000),
      });

      const data = await res.json().catch(()=>null);

      if (!res.ok) {
        setError(data?.error || "Generate failed.");
        return;
      }

      if (!data?.cardsPack?.packId || !data?.cardsPack?.cards?.length) {
        setError("No cards came back. Please try generating again.");
        return;
      }

      const nextPack: GeneratedPack = {
        pdfBase64: data.pdfBase64,
        csv: data.csv || "",
        createdAt: data.createdAt || Date.now(),
        requestKey: data.requestKey || String(Date.now()),
        usedItems: data.usedItems,
        cardsPack: data.cardsPack,
      };

      let hostSaved=false;
      try {
        if(typeof data.hostKey==="string"){
          localStorage.setItem(hostKeyName(nextPack.requestKey),data.hostKey);
          hostSaved=true;
        }
      } catch {}
      setPack(nextPack);
      setShareStatus("");
      rememberGames(savedGame(nextPack));

      try {
        window.localStorage.setItem(LAST_GENERATED_PACK_KEY, JSON.stringify({...nextPack,pdfBase64:undefined}));
      } catch {
        // ignore
      }

      // CRITICAL: update lastPackId every time you generate
      try {
        const packId = data?.cardsPack?.packId || nextPack.requestKey;
        window.localStorage.setItem(LAST_PACK_KEY, packId);

        if (data?.cardsPack?.packId) {
          const storedPack = {
            ...data.cardsPack,
            weeklyPool:
              Array.isArray(data.usedItems) && data.usedItems.length
                ? data.usedItems
                : poolLines,
            usedItems: Array.isArray(data.usedItems) ? data.usedItems : [],
          };

          window.localStorage.setItem(
            `grower-bingo:pack:${packId}`,
            JSON.stringify(storedPack)
          );
        }
      } catch {
        // ignore
      }

      // Option B: caller pool becomes union-of-items-on-cards
      if (Array.isArray(data.usedItems) && data.usedItems.length) {
        try {
          window.localStorage.setItem(SHARED_POOL_KEY, data.usedItems.join("\n"));
        } catch {
          // ignore
        }
      }

      setInfo(hostSaved?`Game ready: ${nextPack.cardsPack?.cards.length} cards. Open Digital Cards to share player links, then use Caller to start.`:"Game saved, but this browser couldn’t keep the host controls. Enable browser storage and generate a new game before hosting.");
    } catch (e: any) {
      setError(e?.name==="TimeoutError"?"The save took too long. Check your connection before trying again.":e?.message || "Generate failed.");
    } finally {
      generationInFlight.current = false;
      setIsGenerating(false);
    }
  }

  async function manualDownloadPdf() {
    if (!pack || pdfBusy) return;
    const filename = `${safeFileName(pack.cardsPack?.title || title)}-${pack.requestKey}.pdf`;
    setPdfBusy(true);setError("");
    try {
      if (pack.pdfBase64) downloadBase64Pdf(filename, pack.pdfBase64);
      else {
        const key=localStorage.getItem(hostKeyName(pack.requestKey));
        const response=await fetch(`/api/packs/${encodeURIComponent(pack.requestKey)}/pdf`,{signal:AbortSignal.timeout(65000),cache:"no-store",headers:key?{Authorization:`Bearer ${key}`}:undefined});
        if (!response.ok || !response.headers.get("content-type")?.includes("application/pdf"))
          throw new Error("Couldn’t prepare the PDF. Your game is saved. Try again or download individual cards.");
        downloadBlob(filename,await response.blob());
      }
      setInfo("PDF download requested. Check Files or Downloads.");
    } catch (e) {setError(e instanceof Error && e.name!=="TimeoutError"?e.message:"The PDF took too long. Your game is saved and can still be played.");}
    finally {setPdfBusy(false);}
  }

  function downloadCsv() {
    if (!pack?.csv) return;
    const filename = `${safeFileName(title)}-${pack.requestKey}.csv`;
    downloadTextFile(filename, pack.csv, "text/csv;charset=utf-8");
  }

  function downloadCardsJson() {
    const cardsPack = pack?.cardsPack;
    if (!cardsPack?.packId) {
      setError("No cardsPack found. Generate a pack first.");
      return;
    }
    setError("");
    const filename = `${safeFileName(title)}-${cardsPack.packId}.cards.json`;
    downloadJsonFile(filename, cardsPack);
    setInfo("cards.json downloaded.");
  }

  function openSinglePicker() {
    setError("");
    setInfo("");
    const firstId = pack?.cardsPack?.cards?.[0]?.id || "";
    setSingleCardId(firstId);
    setSingleOpen(true);
  }

  // ✅ FIXED: no popup tab, use downloadOneCard helper (POST -> blob -> download)
  async function downloadSingleCardPdf() {
    setError("");
    setInfo("");

    const card = pack?.cardsPack?.cards?.find((c) => c.id === singleCardId);
    if (!card) {
      setError("Select a card first.");
      return;
    }

    setIsSingleDownloading(true);
    try {
      await downloadOneCard({
        packId:pack?.cardsPack?.packId,
        title,
        sponsorName,
        bannerImageUrl,
        sponsorLogoUrl,
        card,
      });

      setInfo(`Downloaded single card: ${card.id}`);
      setSingleOpen(false);
    } catch (e: any) {
      setError(e?.message || "Single card PDF failed.");
    } finally {
      setIsSingleDownloading(false);
    }
  }

  // Splash overlay (covers generator until "Let's Play")
  if (showSplash) {
    return (
      <div
        style={{
          minHeight: "100vh",
          display: "grid",
          placeItems: "center",
          padding: 16,
          background: "#0b0f0d",
        }}
      >
        <div style={{ width: "min(520px, 100%)" }}>
          <div
            style={{
              borderRadius: 18,
              overflow: "hidden",
              border: "1px solid rgba(255,255,255,0.12)",
              background: "rgba(0,0,0,0.25)",
            }}
          >
            <img
              src={SPLASH_IMAGE_SRC}
              alt="Harvest Heroes Bingo"
              style={{
                width: "100%",
                height: "auto",
                display: "block",
                objectFit: "contain",
              }}
            />
          </div>

          <button
            onClick={dismissSplash}
            style={{
              width: "100%",
              marginTop: 14,
              padding: "14px 16px",
              borderRadius: 14,
              border: "1px solid rgba(255,255,255,0.18)",
              background: "rgba(17, 24, 39, 0.9)",
              color: "white",
              fontSize: 18,
              fontWeight: 800,
              cursor: "pointer",
            }}
          >
            Let&apos;s Play
          </button>

          <div style={{ marginTop: 10, fontSize: 12, color: "rgba(255,255,255,0.70)" }}>
            Tip: add <b>?nosplash=1</b> to the URL if you want to skip this screen.
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      style={{
        maxWidth: 760,
        margin: "0 auto",
        padding: 16,
        fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, Arial",
      }}
    >
      <h1 style={{ marginTop: 0, fontSize: 32 }}>Grower Bingo Generator</h1>
      <p>Create a pack, share the cards, then open Caller. Play is free.</p>
      {pack?.requestKey ? <section style={{background:"#edf7ee",padding:16,borderRadius:12,marginBottom:16}}>
        <strong>{pack.cardsPack?.title || "Last game"}</strong>
        <p style={{margin:"6px 0 12px"}}>{pack.cardsPack?.cards.length || 0} cards</p>
        <nav aria-label="Current game" style={{display:"flex",flexWrap:"wrap",gap:10}}>
          <a style={primaryLink} href={`/caller?pack=${encodeURIComponent(pack.requestKey)}`}>Open Caller</a>
          <a style={secondaryAction} href={`/winners/${encodeURIComponent(pack.requestKey)}`}>Digital Cards &amp; Winners</a>
        </nav>
        <details style={{marginTop:14}}>
          <summary style={summaryStyle}>Game tools &amp; downloads</summary>
          <div style={toolGroup}>
        {pack.cardsPack?.cards[0] && <><a href={`/card/${encodeURIComponent(pack.requestKey)}/${encodeURIComponent(pack.cardsPack.cards[0].id)}`} target="_blank" rel="noopener noreferrer" style={secondaryAction}>Preview first card</a></>}
        <button type="button" style={secondaryAction} onClick={async()=>{
          try {
            const key=localStorage.getItem(hostKeyName(pack.requestKey));
            if(!key) {setShareStatus("Only the browser with host access can share a private host link for a live game.");return;}
            await navigator.clipboard.writeText(location.origin+`/caller?pack=${encodeURIComponent(pack.requestKey)}#host=${encodeURIComponent(key)}`);
            setShareStatus("Private host link copied. Send only to your co-host. Players get their own card links.");
          } catch {setShareStatus("Couldn’t copy. Open Caller and copy its address.");}
        }}>Copy private host link</button>
          </div>
          <div style={toolGroup}>
            <button type="button" style={secondaryAction} disabled={pdfBusy} onClick={manualDownloadPdf}>{pdfBusy ? "Preparing PDF…" : "Pack PDF"}</button>
            <button type="button" style={secondaryAction} disabled={!pack.cardsPack?.cards?.length} onClick={openSinglePicker}>One card PDF</button>
            <button type="button" style={secondaryAction} disabled={!pack.csv} onClick={downloadCsv}>Roster CSV</button>
            <button type="button" style={secondaryAction} disabled={!pack.cardsPack?.packId} onClick={downloadCardsJson}>Cards JSON</button>
          </div>
          <p style={{marginBottom:0,fontSize:13,overflowWrap:"anywhere"}}>Game ID: {pack.requestKey}</p>
          {shareStatus && <p role="status">{shareStatus}</p>}
        </details>
      </section> : <p><a href="/caller">Open an existing game by ID</a></p>}

      {pastGames.length > 0 && (
        <details style={{background:"#f3f4f6",padding:14,borderRadius:12,marginBottom:16}}>
          <summary style={{cursor:"pointer",fontWeight:700}}>Previous games ({pastGames.length})</summary>
          <p>Reopen original cards and the last saved result for each pack. This list is saved in this browser.</p>
          <ul style={{paddingLeft:20}}>
            {pastGames.map(game => <li key={game.id} style={{marginBottom:12,overflowWrap:"anywhere"}}>
              <strong>{game.title}</strong> · {game.count} cards · Created {new Date(game.createdAt).toLocaleString()}
              <br />
              <small>{game.id}</small><br />
              <a href={`/caller?pack=${encodeURIComponent(game.id)}`}>Open Caller</a>{" · "}
              <a href={`/winners/${encodeURIComponent(game.id)}`}>Digital Cards &amp; Winners</a>
              <div style={{marginTop:6}}>
                <button type="button" style={secondaryAction} onClick={()=>removeFromHistory(game)}>Remove from history</button>
              </div>
            </li>)}
          </ul>
        </details>
      )}

      {historyMessage && <div style={{marginBottom:14,display:"flex",alignItems:"center",gap:10,flexWrap:"wrap"}}>
        <span role="status">{historyMessage}</span>
        {removedGame && <button type="button" style={secondaryAction} onClick={undoRemoveFromHistory}>Undo</button>}
      </div>}

      <div
        style={{
          border: "1px solid #e5e7eb",
          borderRadius: 12,
          padding: 16,
          marginBottom: 16,
        }}
      >
        <div style={{ display: "grid", gap: 12 }}>
          <div>
            <label htmlFor="pack-title" style={{ display: "block", fontWeight: 600, marginBottom: 6 }}>
              Pack title
            </label>
            <input
              id="pack-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              style={{
                width: "100%",
                padding: 12,
                borderRadius: 10,
                border: "1px solid #d1d5db",
                fontSize: 16,
              }}
            />
          </div>

          <div>
            <label htmlFor="card-quantity" style={{ display: "block", fontWeight: 600, marginBottom: 6 }}>
              Cards in this game (1–{MAX_CARDS_PER_PACK})
            </label>
            <input
              id="card-quantity"
              aria-describedby="quantity-tip"
              value={qtyInput}
              onChange={(e) => setQtyInput(e.target.value)}
              inputMode="numeric"
              style={{
                width: "100%",
                maxWidth: 220,
                padding: 12,
                borderRadius: 10,
                border: "1px solid #d1d5db",
                fontSize: 16,
              }}
            />
            <p id="quantity-tip" style={{marginBottom:0,fontSize:13}}>Count cards, not players. Include any extras.</p>
          </div>

          <details>
            <summary style={summaryStyle}>Tie rules shown to players</summary>
            <label htmlFor="tie-notice" style={{display:"block",fontWeight:650,marginBottom:6}}>Tie rules for this pack</label>
            <textarea id="tie-notice" value={tieNotice} onChange={e=>setTieNotice(e.target.value)} placeholder={DEFAULT_TIE_NOTICE}
              maxLength={TIE_NOTICE_LIMIT} rows={4} style={{width:"100%",padding:10,borderRadius:10,border:"1px solid #cbd5e1",fontSize:16}} />
            <small>Leave blank for the default shown above. This is saved with the new pack and shown before players open their cards.</small>
          </details>
          <details>
            <summary style={summaryStyle}>Customize words, banner &amp; sponsor</summary>
            <div style={{marginTop:12,display:"grid",gap:12}}>
          <div>
            <label style={{ display: "block", fontWeight: 600, marginBottom: 6 }}>
              Sponsor name
            </label>
            <input
              value={sponsorName}
              onChange={(e) => setSponsorName(e.target.value)}
              style={{
                width: "100%",
                padding: 12,
                borderRadius: 10,
                border: "1px solid #d1d5db",
                fontSize: 16,
              }}
            />
          </div>

          <div>
            <label style={{ display: "block", fontWeight: 600, marginBottom: 6 }}>
              Banner image URL (top banner)
            </label>
            <input
              value={bannerImageUrl}
              onChange={(e) => setBannerImageUrl(e.target.value)}
              placeholder="/banners/current.png"
              style={{
                width: "100%",
                padding: 12,
                borderRadius: 10,
                border: "1px solid #d1d5db",
                fontSize: 16,
              }}
            />
            <div style={{ marginTop: 6, fontSize: 12, color: "#6b7280" }}>
              Keep the default art or upload this week’s banner. An upload is saved with this game.
              <div><label>Upload banner <input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>{
                const file=e.target.files?.[0];e.currentTarget.value="";if(file) void loadBannerFile(file);
              }} /></label></div>
              {bannerFile && <div>{bannerFile} <button type="button" onClick={()=>{setBannerFile("");setBannerUpload("");}}>Use default art</button></div>}
            </div>
          </div>

          <div>
            <label style={{ display: "block", fontWeight: 600, marginBottom: 6 }}>
              Sponsor logo URL (FREE center square)
            </label>
            <input
              value={sponsorLogoUrl}
              onChange={(e) => setSponsorLogoUrl(e.target.value)}
              placeholder="https://..."
              style={{
                width: "100%",
                padding: 12,
                borderRadius: 10,
                border: "1px solid #d1d5db",
                fontSize: 16,
              }}
            />
          </div>

          <div>
            <div
              style={{
                display: "flex",
                gap: 10,
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <div style={{ fontWeight: 700 }}>
                Square pool items (one per line, need 24+). Current: {poolCount}
              </div>

              <button
                onClick={loadDefaults}
                style={{
                  padding: "10px 14px",
                  borderRadius: 10,
                  border: "1px solid #111827",
                  background: "white",
                  cursor: "pointer",
                }}
              >
                Load defaults
              </button>
            </div>

            <textarea
              value={itemsText}
              onChange={(e) => setItemsText(e.target.value)}
              rows={12}
              style={{
                marginTop: 10,
                width: "100%",
                borderRadius: 10,
                border: "1px solid #d1d5db",
                padding: 12,
                fontFamily:
                  "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
                fontSize: 14,
              }}
            />

            <div style={{ marginTop: 8, fontSize: 12, color: "#6b7280" }}>
              Caller uses only the squares on the cards you generate.
            </div>
          </div>

            </div>
          </details>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 8 }}>
            <button
              onClick={requestGeneration}
              disabled={isGenerating || checkingGame || bannerBusy || !draftReady}
              style={{
                padding: "12px 16px",
                borderRadius: 12,
                border: "1px solid #111827",
                background: isGenerating ? "#9ca3af" : "#111827",
                color: "white",
                cursor: isGenerating ? "not-allowed" : "pointer",
                minWidth: 240,
              }}
            >
              {checkingGame ? "Checking the current game…" : isGenerating ? "Saving the game…" : pack ? "Create a separate game…" : "Generate cards"}
            </button>

          </div>

          {error ? (
            <div role="alert" style={{ marginTop: 10, color: "#b91c1c", fontWeight: 600 }}>
              {error} {gameToEnd && gameToEnd !== pack?.requestKey && <a href={`/caller?pack=${encodeURIComponent(gameToEnd)}`}>Open current Caller</a>}
            </div>
          ) : null}
          {info ? <div role="status" style={{ marginTop: 10, color: "#111827" }}>{info}</div> : null}
        </div>
      </div>

      <dialog ref={confirmDialog} aria-labelledby="new-game-heading" onCancel={closeConfirmation}
        style={{width:"min(440px, calc(100% - 32px))",border:"1px solid #64748b",borderRadius:14,padding:20}}>
        {confirmation && <>
          <h2 id="new-game-heading" style={{marginTop:0}}>{confirmation.step === 1 ? "Create a separate game?" : "Confirm a new game"}</h2>
          <p>The new game will have {confirmation.quantity} cards and its own Caller. The {confirmation.game.count} cards and links for <strong>{confirmation.game.title}</strong> will still work.</p>
          <p>To keep using the same cards, cancel and open the existing Caller instead.</p>
          {confirmation.step === 2 && <label style={{display:"grid",gap:6,marginBottom:14}}>
            Type NEW to confirm
            <input autoComplete="off" value={confirmationText} onChange={event => setConfirmationText(event.target.value)} style={{fontSize:16,padding:8}} />
          </label>}
          <div style={{display:"flex",flexWrap:"wrap",gap:10}}>
            <button type="button" autoFocus onClick={closeConfirmation} style={{padding:10}}>Keep current game</button>
            {confirmation.step === 1 ?
              <button type="button" onClick={() => setConfirmation({...confirmation,step:2})} style={{padding:10}}>Continue</button> :
              <button type="button" disabled={!canCreateDifferentGame(confirmation.game.id,confirmation.game.id,confirmationText)}
                onClick={() => void generatePack(confirmation.quantity,confirmation.game.id,confirmationText)} style={{padding:10}}>Create new game</button>}
          </div>
        </>}
      </dialog>

      {singleOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.45)",
            display: "grid",
            placeItems: "center",
            padding: 16,
            zIndex: 9999,
          }}
          onClick={() => {
            if (!isSingleDownloading) setSingleOpen(false);
          }}
        >
          <div
            style={{
              width: "min(720px, 100%)",
              background: "white",
              borderRadius: 14,
              padding: 16,
              border: "1px solid #e5e7eb",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
              <div style={{ fontSize: 18, fontWeight: 800 }}>Download 1 Card PDF</div>
              <button
                onClick={() => setSingleOpen(false)}
                disabled={isSingleDownloading}
                style={{
                  padding: "8px 12px",
                  borderRadius: 10,
                  border: "1px solid #111827",
                  background: "white",
                  cursor: isSingleDownloading ? "not-allowed" : "pointer",
                }}
              >
                Close
              </button>
            </div>

            <div style={{ marginTop: 12, display: "grid", gap: 10 }}>
              <div style={{ fontSize: 13, color: "#6b7280" }}>
                Select a Card ID from this pack.
              </div>

              <select
                value={singleCardId}
                onChange={(e) => setSingleCardId(e.target.value)}
                style={{
                  width: "100%",
                  padding: 12,
                  borderRadius: 10,
                  border: "1px solid #d1d5db",
                  fontSize: 16,
                }}
              >
                {(pack?.cardsPack?.cards || []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.id}
                  </option>
                ))}
              </select>

              <button
                onClick={downloadSingleCardPdf}
                disabled={isSingleDownloading}
                style={{
                  padding: "12px 16px",
                  borderRadius: 12,
                  border: "1px solid #111827",
                  background: isSingleDownloading ? "#9ca3af" : "#111827",
                  color: "white",
                  cursor: isSingleDownloading ? "not-allowed" : "pointer",
                  minWidth: 240,
                }}
              >
                {isSingleDownloading ? "Downloading..." : "Download selected card"}
              </button>

              <div style={{ fontSize: 12, color: "#6b7280" }}>
                If you do not see a download, your browser may be blocking downloads.
                Try again or use the Winners page download.
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
          }