export declare const USDC_DECIMALS: 6;
export declare const MAX_RECIPIENTS: 10;
export declare const MAX_TOTAL_UNITS: bigint;
export declare class SplitError extends Error {}
export interface StaffInput {
  name: string;
  role?: string;
  wallet?: string;
  hours: string | number;
  points: string | number;
}
export interface SplitRecipient {
  name: string;
  role: string;
  wallet: string;
  hours: string;
  points: string;
  amount: string;
  percent: string;
  status: 'payable' | 'held' | 'no_share';
  holdReason: string | null;
}
export interface Split {
  total: string;
  recipients: SplitRecipient[];
  payableTotal: string;
  heldTotal: string;
}
export declare function scaled(value: unknown, places: number, label: string): bigint;
export declare function toUnits(value: unknown): bigint;
export declare function fromUnits(units: bigint): string;
export declare function computeSplit(input: { total: string | number; staff: StaffInput[] }): Split;
