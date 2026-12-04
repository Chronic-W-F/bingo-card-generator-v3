import { FAN_COLLECTION } from "@/lib/fanEdition";
// app/api/packs/[packId]/route.ts
import { NextResponse } from "next/server";
import {getDb} from "@/lib/firebaseAdmin";
import {validPackId} from "@/lib/hostSession";

// Force Node runtime (firebase-admin)
export const runtime = "nodejs";

type FirestoreCard = {
  id: string;
  size: number;
  gridFlat: string[];
};

function unflattenGrid(size: number, flat: string[]) {
  const out: string[][] = [];
  for (let r = 0; r < size; r++) {
    out.push(flat.slice(r * size, (r + 1) * size));
  }
  return out;
}

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ packId: string }> }
) {
  try {
    const selection = new URL(_req.url).searchParams;
    const cardId = selection.get("card");
    const caller = selection.get("view") === "caller";
    const packId = String((await params).packId || "").trim();
    if (!validPackId(packId)) {
      return NextResponse.json(
        { ok: false, error: "Game not found." },
        { status: 404 }
      );
    }

    const db = getDb();

    const snap = await db.collection(FAN_COLLECTION).doc(packId).get();
    if (!snap.exists) {
      return NextResponse.json(
        { ok: false, error: "Pack not found." },
        { status: 404 }
      );
    }

    const data = snap.data() as any;

    const cards: FirestoreCard[] = Array.isArray(data.cards) ? data.cards : [];
    const requestedCards = cardId ? cards.filter(c => String(c.id) === cardId) : cards;
    if (cardId && !requestedCards.length) {
      return NextResponse.json({ok:false,error:"Card not found in this game."},{status:404});
    }
    const usedItems = Array.isArray(data.usedItems) && data.usedItems.length
      ? data.usedItems.filter((item: unknown) => typeof item === "string")
      : [...new Set(cards.flatMap(card => card.gridFlat.filter((_, index) =>
          !(card.size % 2 === 1 && index === Math.floor(card.size * card.size / 2)))))];
    const cardsExpanded = (caller ? [] : requestedCards).map((c) => ({
      id: String(c.id || ""),
      grid: unflattenGrid(Number(c.size || 5), Array.isArray(c.gridFlat) ? c.gridFlat : []),
    }));

    // ✅ Return the exact shape the client needs (including banner + logo)
    return NextResponse.json({
      ok: true,
      pack: {
        packId: data.packId || packId,
        createdAt: data.createdAt || Date.now(),
        title: data.title || "Syndicate Nights Bingo",
        sponsorName: data.sponsorName || "",

        // ✅ NEW: so shared digital cards match PDF styling
        bannerImageUrl: caller ? undefined : data.bannerImageUrl || "/banners/seed-archives.png",
        sponsorLogoUrl: data.sponsorLogoUrl || "",

        cards: cardsExpanded,
        ...(cardId ? {} : {usedItems}),
      },
    });
  } catch (e: any) {
    console.error("Pack read failed",e?.code || e?.name);
    return NextResponse.json(
      { ok: false, error: "Couldn’t load this game. Try again." },
      { status: 500 }
    );
  }
}
