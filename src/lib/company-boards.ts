export interface CompanyBoard {
  /** Public board slug/token from the company's ATS careers URL */
  board: string;
  /** Human-readable company name */
  company: string;
}

/**
 * Greenhouse public boards: https://boards-api.greenhouse.io/v1/boards/{board}/jobs
 * All 40 boards verified active. Add a company by appending one { board, company } line.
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
  { board: "airbnb", company: "Airbnb" },
  { board: "figma", company: "Figma" },
  { board: "datadog", company: "Datadog" },
  { board: "elastic", company: "Elastic" },
  { board: "anthropic", company: "Anthropic" },
  { board: "cockroachlabs", company: "Cockroach Labs" },
  { board: "airtable", company: "Airtable" },
  { board: "asana", company: "Asana" },
  { board: "pinterest", company: "Pinterest" },
  { board: "reddit", company: "Reddit" },
  { board: "discord", company: "Discord" },
  { board: "roblox", company: "Roblox" },
  { board: "instacart", company: "Instacart" },
  { board: "lyft", company: "Lyft" },
  { board: "block", company: "Block" },
  { board: "chime", company: "Chime" },
  { board: "brex", company: "Brex" },
  { board: "scaleai", company: "Scale AI" },
  { board: "gusto", company: "Gusto" },
  { board: "intercom", company: "Intercom" },
  { board: "calendly", company: "Calendly" },
  { board: "okta", company: "Okta" },
  { board: "zscaler", company: "Zscaler" },
  { board: "launchdarkly", company: "LaunchDarkly" },
  { board: "mixpanel", company: "Mixpanel" },
  { board: "vercel", company: "Vercel" },
  { board: "netlify", company: "Netlify" },
  { board: "planetscale", company: "PlanetScale" },
  { board: "fastly", company: "Fastly" },
  { board: "pagerduty", company: "PagerDuty" },
];

/**
 * Lever public boards: https://api.lever.co/v0/postings/{board}?mode=json
 * Verified active boards. Add a company by appending one { board, company } line.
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
 * All 35 boards verified active. Add a company by appending one { board, company } line.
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
  { board: "modal", company: "Modal" },
  { board: "elevenlabs", company: "ElevenLabs" },
  { board: "runway", company: "Runway" },
  { board: "watershed", company: "Watershed" },
  { board: "langchain", company: "LangChain" },
  { board: "llamaindex", company: "LlamaIndex" },
  { board: "pinecone", company: "Pinecone" },
  { board: "weaviate", company: "Weaviate" },
  { board: "fireworks", company: "Fireworks AI" },
  { board: "cerebras", company: "Cerebras" },
  { board: "baseten", company: "Baseten" },
  { board: "render", company: "Render" },
  { board: "railway", company: "Railway" },
  { board: "clerk", company: "Clerk" },
  { board: "workos", company: "WorkOS" },
  { board: "resend", company: "Resend" },
  { board: "warp", company: "Warp" },
  { board: "neon", company: "Neon" },
  { board: "inngest", company: "Inngest" },
  { board: "temporal", company: "Temporal" },
  { board: "prefect", company: "Prefect" },
  { board: "hex", company: "Hex" },
  { board: "omni", company: "Omni" },
  { board: "airbyte", company: "Airbyte" },
  { board: "hightouch", company: "Hightouch" },
];
