export const config = {
  runtime: "edge",
};

const GITHUB_RELEASE_BASE =
  "https://github.com/shobika23/zippto-night-owl/releases/download/v1.1";

const ALLOWED_FILES: Record<string, string> = {
  "orders.csv": "text/csv; charset=utf-8",
  "customers.csv": "text/csv; charset=utf-8",
  "stores.csv": "text/csv; charset=utf-8",
  "riders.csv": "text/csv; charset=utf-8",
  "experiment_assignment.csv": "text/csv; charset=utf-8",
  "cost_sheet.json": "application/json; charset=utf-8",
  "cost_rider_by_hour.csv": "text/csv; charset=utf-8",
};

export default async function handler(req: Request): Promise<Response> {
  if (req.method !== "GET" && req.method !== "HEAD") {
    return new Response(JSON.stringify({ error: "Method not allowed." }), {
      status: 405,
      headers: { "Content-Type": "application/json" },
    });
  }

  const url = new URL(req.url);
  const rawName = url.pathname.split("/").pop() || "";
  const fileName = decodeURIComponent(rawName);
  const contentType = ALLOWED_FILES[fileName];

  if (!contentType) {
    return new Response(JSON.stringify({ error: "Dataset asset not found." }), {
      status: 404,
      headers: { "Content-Type": "application/json" },
    });
  }

  const upstreamUrl = `${GITHUB_RELEASE_BASE}/${encodeURIComponent(fileName)}`;
  const upstream = await fetch(upstreamUrl, {
    method: req.method,
    redirect: "follow",
  });

  if (!upstream.ok || (!upstream.body && req.method === "GET")) {
    return new Response(
      JSON.stringify({
        error: `Upstream GitHub Release fetch failed for ${fileName} (HTTP ${upstream.status}).`,
      }),
      {
        status: upstream.status >= 400 ? upstream.status : 502,
        headers: { "Content-Type": "application/json" },
      }
    );
  }

  const headers = new Headers({
    "Content-Type": contentType,
    "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800",
    "Access-Control-Allow-Origin": "*",
  });
  const contentLength = upstream.headers.get("content-length");
  if (contentLength) {
    headers.set("Content-Length", contentLength);
  }

  return new Response(req.method === "HEAD" ? null : upstream.body, {
    status: 200,
    headers,
  });
}
