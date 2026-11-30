export type AvailabilityCheck = {
  service: string;
  url: string;
  fetched_on: string;
  method: string;
  result: "listed" | "not_available_notice" | "no_title_page";
  page_says: string;
};
export type AvailabilityRecord = {
  slug: string;
  country: "IN";
  status: "confirmed" | "unconfirmed";
  home: { service: string; access: "subscription" | "free-ads"; seasons_listed: number | null } | null;
  checks: AvailabilityCheck[];
  checked_on: string;
  note?: string;
};
export type ConfirmedHome = {
  service: string;
  access: "subscription" | "free-ads";
  seasons_listed: number | null;
  url: string;
  checked_on: string;
};
export const RECORD_MAX_AGE_DAYS: number;
export function isoDay(value: unknown): number;
export function recordErrors(record: unknown, slug: string, now?: number): string[];
export function confirmedHome(record: AvailabilityRecord | null | undefined, now?: number): ConfirmedHome | null;
export function platformTokens(platform: string): string[];
export function sameService(platform: string, service: string): boolean;
export function titleProblem(platform: string, record: AvailabilityRecord | null | undefined, now?: number): string | null;
