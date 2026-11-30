export type AvailabilityCheck = {
  service: string;
  url: string;
  fetched_at: string;
  method: string;
  result: "title_page" | "not_available_notice" | "no_title_page";
  page_says: string;
};
export type LanguagesShown = { audio: string[] | null; subtitles: string[] | null } | null;
export type AvailabilityRecord = {
  slug: string;
  country: "IN";
  checks: AvailabilityCheck[];
} & (
  | {
      status: "title_page";
      service: string;
      season_scope: { confirmed: null; shown_on_page: number[] | null };
      plan: { confirmed: null; page_cta: string };
      languages_shown: LanguagesShown;
    }
  | { status: "unconfirmed" }
);
export type TitlePage = { service: string; url: string; checked_at: string; languages: LanguagesShown };
export const RECORD_MAX_AGE_DAYS: number;
export function stamp(value: unknown): number;
export function recordErrors(record: unknown, slug: string, now?: number): string[];
export function titlePage(record: AvailabilityRecord | null | undefined, now?: number): TitlePage | null;
export function platformTokens(platform: string): string[];
export function sameService(platform: string, service: string): boolean;
export function titleMayNameService(platform: string, record: AvailabilityRecord | null | undefined, now?: number): boolean;
export function watchLine(page: TitlePage | null, dateText: string): string;
export function sourceClaims(json: unknown): Array<[string, string]>;
export function indiaClaims(text: string, page?: TitlePage | null): string[];
