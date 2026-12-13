export interface CompanyBoard {
  /** Public board slug/token from the company's ATS careers URL */
  board: string;
  /** Human-readable company name */
  company: string;
}

/**
 * Greenhouse public boards: https://boards-api.greenhouse.io/v1/boards/{board}/jobs
 * Add a company by appending one { board, company } line.
 */
export const GREENHOUSE_BOARDS: CompanyBoard[] = [
  { board: "razorpaysoftwareprivatelimited", company: "Razorpay" },
  { board: "groww", company: "Groww" },
  { board: "stripe", company: "Stripe" },
  { board: "gitlab", company: "GitLab" },
  { board: "cloudflare", company: "Cloudflare" },
  { board: "databricks", company: "Databricks" },
  { board: "rubrik", company: "Rubrik" },
  { board: "twilio", company: "Twilio" },
  { board: "mongodb", company: "MongoDB" },
  { board: "coinbase", company: "Coinbase" },
];

/**
 * Lever public boards: https://api.lever.co/v0/postings/{board}?mode=json
 * Add a company by appending one { board, company } line.
 */
export const LEVER_BOARDS: CompanyBoard[] = [
  { board: "cred", company: "CRED" },
  { board: "meesho", company: "Meesho" },
  { board: "paytm", company: "Paytm" },
  { board: "fampay", company: "FamPay" },
  { board: "hevo", company: "Hevo Data" },
  { board: "binance", company: "Binance" },
  { board: "palantir", company: "Palantir" },
  { board: "zoox", company: "Zoox" },
  { board: "anchorage", company: "Anchorage Digital" },
];

/**
 * Ashby public boards: https://api.ashbyhq.com/posting-api/job-board/{board}
 * Add a company by appending one { board, company } line.
 */
export const ASHBY_BOARDS: CompanyBoard[] = [
  { board: "linear", company: "Linear" },
  { board: "notion", company: "Notion" },
  { board: "supabase", company: "Supabase" },
  { board: "posthog", company: "PostHog" },
  { board: "perplexity", company: "Perplexity" },
  { board: "cohere", company: "Cohere" },
  { board: "vanta", company: "Vanta" },
  { board: "replit", company: "Replit" },
  { board: "ramp", company: "Ramp" },
  { board: "openai", company: "OpenAI" },
];
