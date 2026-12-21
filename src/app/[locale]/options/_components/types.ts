export interface Quote {
  bid: number | null;
  ask: number | null;
  premium: number;
  iv: number;
}

export interface ChainRow {
  strike: number;
  call: Quote;
  put: Quote;
  itmCall: boolean;
  itmPut: boolean;
}

export interface TradeState {
  row: ChainRow;
  side: "call" | "put";
  mode: "buy" | "write";
}
