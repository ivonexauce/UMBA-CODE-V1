export type ModelCategory = "open-source" | "free-hosted" | "free-trial" | "limited-free-tier" | "paid"

export interface CategoryDefinition {
  id: ModelCategory
  label: string
  shortLabel: string
  description: string
}

export const modelCategories: CategoryDefinition[] = [
  {
    id: "open-source",
    label: "Open-source / self-host",
    shortLabel: "Open-source",
    description: "Model weights or runtimes you host yourself. No hosted provider quota applies, but hardware and model licences do.",
  },
  {
    id: "free-hosted",
    label: "Free hosted inference",
    shortLabel: "Free hosted",
    description: "Hosted API access with zero-priced model variants, usually rate-limited and subject to change.",
  },
  {
    id: "free-trial",
    label: "Free trial credits",
    shortLabel: "Free trial",
    description: "One-off or trial-bound credits or trial keys. These are not permanent free tiers.",
  },
  {
    id: "limited-free-tier",
    label: "Limited free tier",
    shortLabel: "Limited free tier",
    description: "An ongoing free allowance with published limits, data-use terms or regional conditions.",
  },
  {
    id: "paid",
    label: "Paid API",
    shortLabel: "Paid API",
    description: "Paid access where no recurring public free API tier was verified in this review.",
  },
]

export interface SourceLink {
  label: string
  url: string
}

export interface DirectoryEntry {
  id: string
  provider: string
  category: ModelCategory
  accessLabel: string
  summary: string
  facts: string[]
  caveats: string[]
  sources: SourceLink[]
  tags: string[]
  verified: string
}

export const directoryVerified = "2026-12-20"
export const directoryVerifiedLabel = "20 December 2026"

export const directoryEntries: DirectoryEntry[] = [
  {
    id: "ollama-local",
    provider: "Ollama (local runtime)",
    category: "open-source",
    accessLabel: "MIT-licensed local runtime",
    summary: "Run open-weight models on your own machine with the MIT-licensed Ollama runtime. Local inference needs no account or API key.",
    facts: [
      "Local inference has no hosted provider quota and no account requirement.",
      "Ollama Cloud is a separate hosted, plan-billed product that requires an Ollama account.",
      "The Ollama runtime is MIT licensed; individual model licences are separate.",
    ],
    caveats: [
      "Check each model card's licence before use or redistribution — open-weight licences vary.",
      "Ollama Cloud free allowances and other local runtimes (LM Studio, llama.cpp) were not verified in this review.",
    ],
    sources: [
      { label: "Ollama documentation", url: "https://docs.ollama.com/" },
      { label: "Ollama runtime licence", url: "https://raw.githubusercontent.com/ollama/ollama/main/LICENSE" },
    ],
    tags: ["self-host", "local", "open-weight", "no account"],
    verified: directoryVerified,
  },
  {
    id: "openrouter-free",
    provider: "OpenRouter",
    category: "free-hosted",
    accessLabel: "`:free` model variants (limited)",
    summary: "OpenRouter lists separate `:free` model variants with zero token price and their own account-level request limits.",
    facts: [
      "14 `:free` variants were present in OpenRouter's public models API on 20 December 2026. The free line-up changes often.",
      "Rate limits: 20 requests per minute, and either 50 requests per day (fewer than 10 credits purchased) or 1,000 requests per day (at least 10 credits).",
      "A free account is sufficient. A negative credit balance can return HTTP 402, including for free models.",
    ],
    caveats: [
      "A fallback to a paid model can incur charges even when the first model was `:free`. Check fallback arrays carefully.",
      "OpenRouter says providers that log data, or whose policy cannot be confirmed, are excluded from free routing unless the model-training setting is enabled.",
    ],
    sources: [
      { label: "OpenRouter rate limits", url: "https://openrouter.ai/docs/api-reference/limits" },
      { label: "OpenRouter free model variants", url: "https://openrouter.ai/docs/guides/routing/model-variants/free.md" },
    ],
    tags: ["hosted", "rate-limited", "free variants", "openrouter"],
    verified: directoryVerified,
  },
  {
    id: "google-ai-studio",
    provider: "Google AI Studio / Gemini API",
    category: "limited-free-tier",
    accessLabel: "Unpaid quota for selected models",
    summary: "Google publishes a free tier with limited access to certain models and Google AI Studio. Content submitted on the free tier can be used to improve Google products.",
    facts: [
      "The free tier includes limited model access and free input/output tokens for eligible models; paid tiers are not used to improve Google products.",
      "Rate limits apply per project, not per API key. Daily quotas reset at midnight Pacific time.",
      "Published free-tier limits cover only some models. Mainstream text-model limits are shown in Google AI Studio and are not guaranteed.",
    ],
    caveats: [
      "18+ only. Google says human reviewers may read, annotate and process free-tier input and output — do not submit sensitive, confidential or personal data.",
      "For API clients made available to users in the EEA, Switzerland or the UK, Google's terms say only Paid Services may be used.",
      "Google's docs list some newer models as not available on the free tier. Check model availability before relying on it.",
    ],
    sources: [
      { label: "Gemini API pricing", url: "https://ai.google.dev/pricing" },
      { label: "Gemini API rate limits", url: "https://ai.google.dev/gemini-api/docs/rate-limits" },
      { label: "Gemini API terms", url: "https://ai.google.dev/gemini-api/terms" },
    ],
    tags: ["hosted", "free tier", "gemini", "data terms", "region terms"],
    verified: directoryVerified,
  },
  {
    id: "groq-free",
    provider: "Groq",
    category: "limited-free-tier",
    accessLabel: "Free plan (rate-limited)",
    summary: "Groq documents a Free plan with per-model requests-per-minute, requests-per-day and token limits.",
    facts: [
      "Rate limits apply at the organisation level, not per user; cached tokens do not count toward limits; exceeding a limit returns HTTP 429.",
      "Groq's rate-limits page renders a 'Free Plan Limits' table, but surrounding prose refers to base Developer plan limits.",
      "Exact limits vary per organisation and should be confirmed in the Groq console.",
    ],
    caveats: [
      "Because the official page is internally ambiguous, treat its numbers as a starting reference and verify your organisation's active limits in the console.",
      "Free-plan model availability is a small subset of Groq's catalog and changes over time.",
    ],
    sources: [{ label: "Groq rate limits", url: "https://console.groq.com/docs/rate-limits" }],
    tags: ["hosted", "free plan", "rate-limited", "groq"],
    verified: directoryVerified,
  },
  {
    id: "cloudflare-workers-ai",
    provider: "Cloudflare Workers AI",
    category: "limited-free-tier",
    accessLabel: "10,000 Neurons/day free allocation",
    summary: "Cloudflare includes a daily free allocation of 10,000 Neurons on both Workers Free and Workers Paid plans.",
    facts: [
      "Anyone can use a total of 10,000 Neurons per day at no charge; all limits reset daily at 00:00 UTC.",
      "Usage past the allocation is billed on the Paid plan; exceeding a daily limit makes further operations fail with an error.",
      "Some models require a paid billing method and are excluded from the free allocation.",
    ],
    caveats: [
      "10,000 Neurons/day is a small developer allowance for many models — not a production-scale free tier.",
      "Check each model's page before assuming it is usable with the free allocation.",
    ],
    sources: [{ label: "Workers AI pricing", url: "https://developers.cloudflare.com/workers-ai/platform/pricing/" }],
    tags: ["hosted", "neurons", "daily allowance", "cloudflare"],
    verified: directoryVerified,
  },
  {
    id: "cohere-trial",
    provider: "Cohere",
    category: "free-trial",
    accessLabel: "Trial keys: 1,000 API calls/month",
    summary: "Cohere trial keys are free but capped at 1,000 API calls per month, with additional per-endpoint rate limits.",
    facts: [
      "Trial keys are free but limited in usage; trial keys (and production keys on newer Chat model variants) are limited to 1,000 API calls a month.",
      "Published trial limits include 20 requests/min for Chat models, 2,000 inputs/min for Embed, 10 req/min for Rerank and 100 req/min for Tokenize.",
      "Evaluation keys are also free, carry production-key rate limits and are granted by Cohere.",
    ],
    caveats: [
      "Cohere's rate-limit page does not state region eligibility or credit-card requirements for trial keys — confirm in Cohere's console or with Cohere.",
      "Different endpoints have different limits; review the endpoint table before choosing a workload.",
    ],
    sources: [{ label: "Cohere rate limits", url: "https://docs.cohere.com/docs/rate-limits" }],
    tags: ["hosted", "trial key", "monthly calls", "cohere"],
    verified: directoryVerified,
  },
  {
    id: "cerebras-trial",
    provider: "Cerebras",
    category: "free-trial",
    accessLabel: "$5 free trial credits (30 days)",
    summary: "Cerebras offers $5 in free trial credits after adding a verified payment method. It states there is no permanently free tier.",
    facts: [
      "New accounts receive $5 in free credits after adding a verified payment method; credits expire 30 days after they are granted.",
      "Cerebras explicitly states there is no permanently free tier and no renewing always-free or per-model allowance.",
      "Skipping a payment method leaves Playground and API access inactive.",
    ],
    caveats: [
      "This is a time- and credit-bounded trial, not an ongoing free API tier.",
      "Trial rate limits differ per model; review the published trial table.",
    ],
    sources: [{ label: "Cerebras rate limits and free trial", url: "https://inference-docs.cerebras.ai/support/rate-limits" }],
    tags: ["hosted", "trial credits", "payment method", "cerebras"],
    verified: directoryVerified,
  },
  {
    id: "mistral-paid",
    provider: "Mistral AI La Plateforme",
    category: "paid",
    accessLabel: "Paid API — free mode excludes the API",
    summary: "Mistral's Free mode includes a monthly allowance for its Vibe and Studio apps, but no API usage.",
    facts: [
      "API keys created on the Free plan fail model requests with HTTP status 402 (code 2314).",
      "Mistral's docs say Free mode includes only Vibe usage; API usage is pay-as-you-go from prepaid credits.",
      "Paid plans listed on Mistral's pricing page include Pro, Team and Enterprise.",
    ],
    caveats: [
      "Older guides describing an experimental free API tier no longer match Mistral's current documentation.",
      "A moderation model appears as free in the pricing table; that exception does not make general chat API usage free.",
    ],
    sources: [
      { label: "Mistral usage limits", url: "https://docs.mistral.ai/admin/billing-usage/usage-limits" },
      { label: "Mistral pricing", url: "https://mistral.ai/pricing" },
    ],
    tags: ["paid", "no free api", "mistral"],
    verified: directoryVerified,
  },
  {
    id: "huggingface-inference",
    provider: "Hugging Face Inference Providers",
    category: "paid",
    accessLabel: "Paid credits — no free monthly allowance",
    summary: "Hugging Face free accounts receive no monthly Inference Providers credits; credits must be purchased.",
    facts: [
      "Hugging Face's pricing table lists monthly credits as 'None' for Free Users, with extra usage available by purchasing credits.",
      "PRO includes $2.00 per month in credits; Team and Enterprise include $2.00 per seat per month.",
      "Hugging Face passes through provider rates without markup.",
    ],
    caveats: [
      "Free accounts can still use Inference Providers by purchasing credits.",
      "Monthly included credits for paid plans are not a free tier for free accounts.",
    ],
    sources: [{ label: "Inference Providers pricing", url: "https://huggingface.co/docs/inference-providers/pricing" }],
    tags: ["paid", "credits", "hugging face"],
    verified: directoryVerified,
  },
  {
    id: "openai-paid",
    provider: "OpenAI API",
    category: "paid",
    accessLabel: "Paid API — no recurring free tier published",
    summary: "OpenAI's API pricing page lists paid per-token and per-minute rates. No recurring free API tier was found in the pricing documentation.",
    facts: [
      "The API pricing documentation lists paid tables for standard, fast, ultrafast, batch and flex processing plus paid tools.",
      "No recurring free API tier was published on the pricing page reviewed on 20 December 2026.",
    ],
    caveats: [
      "A guide about claiming API credits linked from the pricing page was not verified as a free tier in this review.",
      "Promotional credits, if any, are separate from a standing free API allowance.",
    ],
    sources: [{ label: "OpenAI API pricing", url: "https://platform.openai.com/docs/pricing" }],
    tags: ["paid", "openai"],
    verified: directoryVerified,
  },
  {
    id: "deepseek-paid",
    provider: "DeepSeek API",
    category: "paid",
    accessLabel: "Paid API — no recurring free quota published",
    summary: "DeepSeek's official API documentation lists paid per-million-token pricing with peak and off-peak rates.",
    facts: [
      "Pricing is charged per million tokens with peak and off-peak rates and concurrency limits.",
      "A granted balance can be consumed before a topped-up balance, but no recurring free quota is published.",
    ],
    caveats: [
      "Check the official pricing page for current rates and promotional balance terms.",
      "A granted balance is not the same as a recurring free tier.",
    ],
    sources: [{ label: "DeepSeek API pricing", url: "https://api-docs.deepseek.com/quick_start/pricing" }],
    tags: ["paid", "deepseek"],
    verified: directoryVerified,
  },
]

export interface RetiredService {
  provider: string
  status: string
  detail: string
  source: SourceLink
}

export const retiredServices: RetiredService[] = [
  {
    provider: "GitHub Models",
    status: "Retired 30 July 2026",
    detail:
      "GitHub Models has been fully retired. The playground, model catalog, inference API and bring-your-own-key access are no longer available. Guides that still list free GitHub Models rate limits are out of date.",
    source: {
      label: "GitHub Docs — GitHub Models retirement",
      url: "https://docs.github.com/en/github-models/use-github-models/prototyping-with-ai-models",
    },
  },
]

export function categoryById(id: ModelCategory): CategoryDefinition {
  return modelCategories.find((category) => category.id === id) ?? modelCategories[0]!
}

export function searchDirectory(entries: DirectoryEntry[], query: string, category: ModelCategory | "all"): DirectoryEntry[] {
  const needle = query.trim().toLowerCase()
  return entries.filter((entry) => {
    if (category !== "all" && entry.category !== category) return false
    if (!needle) return true
    const haystack = [
      entry.provider,
      entry.accessLabel,
      entry.summary,
      categoryById(entry.category).label,
      ...entry.facts,
      ...entry.caveats,
      ...entry.tags,
    ]
      .join(" ")
      .toLowerCase()
    return needle.split(/\s+/).every((word) => haystack.includes(word))
  })
}
