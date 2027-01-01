const JOIN_CODE_RE = /^\/j\/([A-Za-z0-9]{6,16})$/;
// Exactly one Content-Security-Policy is sent for /j/<CODE>: it is set here (not in
// _headers, whose rules follow the requested asset path) so the /* policy never adds a second one.
const JOIN_CSP =
  "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: https://qalart-22edwadwq134r.quantomatter.uk; font-src 'self'; media-src 'self' data:; connect-src 'self' https://qalart-22edwadwq134r.quantomatter.uk; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const { pathname } = url;

    if (pathname === "/api" || pathname.startsWith("/api/")) {
      // The API rate-limits by address: pass only Cloudflare's own client IP, never a client's.
      const headers = new Headers(request.headers);
      headers.delete("x-real-ip");
      const cfIp = headers.get("cf-connecting-ip")?.trim();
      if (cfIp) headers.set("x-real-ip", cfIp);
      else headers.delete("x-real-ip");
      return fetch(new Request(request, { headers }));
    }

    if ((request.method === "GET" || request.method === "HEAD") && JOIN_CODE_RE.test(pathname)) {
      // Serve the one static join page at this URL: no redirect, so the code and any
      // `#` fragment the browser holds stay untouched.
      // Ask for /join, not /join.html: html_handling "drop-trailing-slash" 307s /join.html to /join.
      const assetRequest = new Request(new URL("/join", url.origin), {
        method: request.method,
        headers: request.headers,
      });
      const res = await env.ASSETS.fetch(assetRequest);
      const headers = new Headers(res.headers);
      headers.delete("content-security-policy");
      headers.set("content-security-policy", JOIN_CSP);
      headers.set("x-robots-tag", "noindex");
      return new Response(request.method === "HEAD" ? null : res.body, {
        status: res.status,
        statusText: res.statusText,
        headers,
      });
    }

    return env.ASSETS.fetch(request);
  },
};
