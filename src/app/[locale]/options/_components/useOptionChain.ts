import { useCallback, useEffect, useRef, useState } from "react";
import type { ChainRow, Quote } from "./types";

interface RawQuote {
  bid?: number | null;
  ask?: number | null;
  premium?: number | null;
  iv?: number | null;
}

interface RawRow {
  strike: number;
  call: RawQuote;
  put: RawQuote;
  itmCall?: boolean;
  itmPut?: boolean;
}

function normalizeQuote(q: RawQuote | undefined): Quote {
  const bid = q?.bid;
  const ask = q?.ask;
  const premium = q?.premium;
  return {
    bid: typeof bid === "number" && Number.isFinite(bid) ? bid : null,
    ask: typeof ask === "number" && Number.isFinite(ask) ? ask : null,
    premium:
      typeof premium === "number" && Number.isFinite(premium)
        ? premium
        : typeof bid === "number" && typeof ask === "number"
          ? (bid + ask) / 2
          : 0,
    iv: typeof q?.iv === "number" && Number.isFinite(q.iv) ? q.iv : 0,
  };
}

function normalizeRow(r: RawRow): ChainRow {
  return {
    strike: r.strike,
    call: normalizeQuote(r.call),
    put: normalizeQuote(r.put),
    itmCall: Boolean(r.itmCall),
    itmPut: Boolean(r.itmPut),
  };
}

// Structural-sharing merge: unchanged strikes keep their object identity so
// memoized rows in ChainTable do not re-render on every poll.
function mergeChain(prev: ChainRow[], next: ChainRow[]): ChainRow[] {
  const prevByStrike = new Map(prev.map((r) => [r.strike, r]));
  return next.map((row) => {
    const old = prevByStrike.get(row.strike);
    if (
      old &&
      old.itmCall === row.itmCall &&
      old.itmPut === row.itmPut &&
      sameQuote(old.call, row.call) &&
      sameQuote(old.put, row.put)
    ) {
      return old;
    }
    return row;
  });
}

function sameQuote(a: Quote, b: Quote): boolean {
  return (
    a.bid === b.bid &&
    a.ask === b.ask &&
    a.premium === b.premium &&
    a.iv === b.iv
  );
}

export function useOptionChain(market: string | undefined) {
  const [chain, setChain] = useState<ChainRow[]>([]);
  const [chainLoading, setChainLoading] = useState(false);
  const chainRef = useRef<ChainRow[]>([]);

  const load = useCallback(async () => {
    if (!market) return;
    setChainLoading(true);
    try {
      const res = await fetch(`/api/options/chain?market=${encodeURIComponent(market)}`);
      if (!res.ok) return;
      const data = (await res.json()) as { rows?: RawRow[] };
      const rows = (data.rows ?? []).map(normalizeRow);
      const merged = mergeChain(chainRef.current, rows);
      chainRef.current = merged;
      setChain(merged);
    } finally {
      setChainLoading(false);
    }
  }, [market]);

  useEffect(() => {
    void load();
  }, [load]);

  return { chain, chainLoading, reload: load };
}
