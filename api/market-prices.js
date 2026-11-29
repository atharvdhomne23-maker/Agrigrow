const RESOURCE_ID = "9ef84268-d588-465a-a308-a864a43d0070";
const ALLOWED_STATES = new Set(["Maharashtra", "Madhya Pradesh", "Gujarat", "Karnataka"]);

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "s-maxage=900, stale-while-revalidate=3600");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const apiKey = process.env.DATA_GOV_IN_API_KEY;
  if (!apiKey) {
    return res.status(503).json({
      error: "Live mandi data is not configured yet.",
      setup: "Add DATA_GOV_IN_API_KEY to Vercel Environment Variables. Get an API key from data.gov.in.",
      source: "data.gov.in"
    });
  }

  const commodity = String(req.query.commodity || "").trim().slice(0, 50);
  const state = String(req.query.state || "Maharashtra").trim();
  const district = String(req.query.district || "").trim().slice(0, 50);
  const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 100);

  if (!commodity) return res.status(400).json({ error: "commodity is required" });
  if (!ALLOWED_STATES.has(state)) return res.status(400).json({ error: "Unsupported state filter" });

  const url = new URL("https://api.data.gov.in/resource/" + RESOURCE_ID);
  url.searchParams.set("api-key", apiKey);
  url.searchParams.set("format", "json");
  url.searchParams.set("limit", String(limit));
  url.searchParams.set("filters[state.keyword]", state);
  url.searchParams.set("filters[commodity]", commodity);
  if (district) url.searchParams.set("filters[district]", district);

  try {
    const upstream = await fetch(url, {
      method: "GET",
      headers: {
        Accept: "application/json",
        "User-Agent": "AGRIGROW/1.0 (mandi-price-service)"
      },
      signal: AbortSignal.timeout(12000)
    });
    if (!upstream.ok) {
      console.error("data.gov.in returned", upstream.status);
      return res.status(502).json({ error: "The government market-data provider could not complete the request.", providerStatus: upstream.status });
    }
    const payload = await upstream.json();
    const records = Array.isArray(payload.records) ? payload.records : [];
    const normalized = records.map(row => ({
      state: row.state || state,
      district: row.district || "",
      market: row.market || "",
      commodity: row.commodity || commodity,
      variety: row.variety || "",
      grade: row.grade || "",
      arrivalDate: row.arrival_date || "",
      minPrice: Number(row.min_price),
      maxPrice: Number(row.max_price),
      modalPrice: Number(row.modal_price),
      unit: "quintal"
    })).filter(row => Number.isFinite(row.modalPrice) && row.modalPrice > 0);

    return res.status(200).json({
      source: "Government of India Open Government Data (data.gov.in), AGMARKNET",
      resourceId: RESOURCE_ID,
      fetchedAt: new Date().toISOString(),
      total: Number(payload.total) || normalized.length,
      count: normalized.length,
      records: normalized
    });
  } catch (error) {
    console.error("Market data fetch failed:", {
      name: error.name,
      message: error.message,
      causeCode: error.cause && error.cause.code,
      causeMessage: error.cause && error.cause.message
    });
    return res.status(502).json({ error: "Unable to reach the government market-data provider. Please try again later." });
  }
};
