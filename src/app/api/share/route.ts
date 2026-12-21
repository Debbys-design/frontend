import { NextResponse } from "next/server";
import { ApiError } from "../../../lib/api/client";
import { getHistory } from "../../../lib/api/history";
import { getSpot } from "../../../lib/api/market";
import type { Position } from "../../../lib/api/types";
import { signShareId } from "../../../lib/share/payload";
import { priceStrategy, STRATEGY_TEMPLATES } from "../../../lib/strategy/pricing";

const NO_STORE = { "cache-control": "no-store" };

const badRequest = (error: string, field?: string) =>
  NextResponse.json({ error, ...(field ? { field } : {}) }, { status: 400, headers: NO_STORE });

const isHttpUrl = (value: string): boolean => {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
};

const siteUrl = () => (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, "");

const signingSecret = () => process.env.SHARE_SIGNING_SECRET ?? "";

const findPosition = async (token: string, positionId: string): Promise<Position | null> => {
  const pageSize = 200;
  for (let offset = 0; ; offset += pageSize) {
    const page = await getHistory(token, { offset, limit: pageSize });
    const match = page.trades.find((t) => t.id === positionId);
    if (match) return match;
    if (!page.has_more) return null;
  }
};

const pnlPct = (position: Position): number => {
  if (!position.entry_premium) return 0;
  const pnl = position.realized_pnl ?? 0;
  return Math.round((pnl / position.entry_premium) * 100);
};

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return badRequest("Invalid JSON body");
  }

  const url = body.url;
  if (typeof url !== "string" || url.length === 0) {
    return badRequest("url is required", "url");
  }
  if (!isHttpUrl(url)) {
    return badRequest("url must be an http or https URL", "url");
  }

  const secret = signingSecret();
  if (!secret) {
    return NextResponse.json({ error: "Sharing is not configured" }, { status: 503, headers: NO_STORE });
  }

  const kind = body.kind;
  if (kind === "trade") {
    const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
    if (!token) {
      return NextResponse.json({ error: "Sign in to share a trade" }, { status: 401, headers: NO_STORE });
    }
    const positionId = body.positionId;
    if (typeof positionId !== "string" || positionId.length === 0) {
      return badRequest("positionId is required", "positionId");
    }
    let position: Position | null;
    try {
      position = await findPosition(token, positionId);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        return NextResponse.json({ error: "Session expired" }, { status: 401, headers: NO_STORE });
      }
      throw err;
    }
    if (!position) {
      return NextResponse.json({ error: "Trade not found" }, { status: 404, headers: NO_STORE });
    }
    const privacy = (body.privacy ?? {}) as { hideAbsolutePnl?: boolean };
    const id = await signShareId(
      {
        kind: "trade",
        pnlPct: pnlPct(position),
        ...(privacy.hideAbsolutePnl ? {} : { pnlAbs: position.realized_pnl ?? 0 }),
        underlying: position.underlying,
        optionType: position.option_type,
        positionType: position.position_type,
        strike: position.strike,
        expiryDays: position.expiry_days,
      },
      secret,
    );
    const base = siteUrl();
    return NextResponse.json(
      { id, url: `${base}/share/${id}`, imageUrl: `${base}/api/og/trade?id=${id}` },
      { status: 200, headers: NO_STORE },
    );
  }

  if (kind === "strategy") {
    const templateId = body.templateId;
    const underlying = body.underlying;
    const expiryDays = body.expiryDays;
    const contracts = typeof body.contracts === "number" ? body.contracts : 1;
    if (typeof templateId !== "string" || !(templateId in STRATEGY_TEMPLATES)) {
      return badRequest("Unknown strategy template", "templateId");
    }
    if (typeof underlying !== "string" || !["BTC", "ETH"].includes(underlying)) {
      return badRequest("Unsupported underlying", "underlying");
    }
    if (typeof expiryDays !== "number" || expiryDays <= 0) {
      return badRequest("expiryDays must be positive", "expiryDays");
    }
    const spot = await getSpot([underlying]);
    const price = spot.prices[underlying];
    const vol = spot.vols[underlying];
    if (price === undefined || vol === undefined) {
      return NextResponse.json({ error: "Market data unavailable" }, { status: 502, headers: NO_STORE });
    }
    const priced = priceStrategy(templateId, { spot: price, vol, expiryDays, contracts });
    const id = await signShareId(
      {
        kind: "strategy",
        structure: priced.structure,
        underlying,
        expiryDays,
        legs: priced.legs,
      },
      secret,
    );
    const base = siteUrl();
    return NextResponse.json(
      { id, url: `${base}/share/${id}`, imageUrl: `${base}/api/og/trade?id=${id}` },
      { status: 200, headers: NO_STORE },
    );
  }

  return badRequest("Unsupported share kind", "kind");
}
