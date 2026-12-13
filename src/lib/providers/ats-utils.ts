import type { CompanyBoard } from "@/lib/company-boards";
import { matchesCountryFilter } from "@/lib/jobs/normalize";
import type {
  JobPlatform,
  JobProviderQuery,
  ProviderFetchResult,
  ProviderJobCandidate,
} from "@/types/job";

const BOARD_CONCURRENCY = 5;

/**
 * Fetches all configured company boards in parallel (bounded concurrency),
 * skips any board that fails, and filters jobs by target country.
 */
export async function fetchBoardsInParallel(
  platform: JobPlatform,
  boards: CompanyBoard[],
  { country }: JobProviderQuery,
  fetchBoard: (board: CompanyBoard) => Promise<ProviderJobCandidate[]>
): Promise<ProviderFetchResult> {
  if (boards.length === 0) {
    return {
      platform,
      status: "skipped",
      candidates: [],
      error: `No company boards configured for ${platform}.`,
    };
  }

  const settled: PromiseSettledResult<ProviderJobCandidate[]>[] = new Array(
    boards.length
  );
  let nextIndex = 0;

  async function worker() {
    while (nextIndex < boards.length) {
      const current = nextIndex++;
      try {
        const value = await fetchBoard(boards[current]);
        settled[current] = { status: "fulfilled", value };
      } catch (reason) {
        settled[current] = { status: "rejected", reason };
      }
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(BOARD_CONCURRENCY, boards.length) }, () =>
      worker()
    )
  );

  const collected: ProviderJobCandidate[] = [];
  let succeededBoards = 0;

  for (let i = 0; i < settled.length; i++) {
    const result = settled[i];
    if (result.status === "fulfilled") {
      succeededBoards += 1;
      for (const candidate of result.value) {
        if (
          matchesCountryFilter(
            candidate.job.location,
            candidate.job.country,
            country
          )
        ) {
          collected.push(candidate);
        }
      }
    } else {
      console.warn(
        `[${platform}] Skipping failed board "${boards[i].board}": ${
          result.reason instanceof Error ? result.reason.message : "Fetch error"
        }`
      );
    }
  }

  if (succeededBoards === 0) {
    return {
      platform,
      status: "error",
      candidates: [],
      error: `All ${platform} company boards failed to respond.`,
    };
  }

  return {
    platform,
    status: "ok",
    candidates: collected,
  };
}
