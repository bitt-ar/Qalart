export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === "/api" || pathname.startsWith("/api/")) {
      return fetch(request);
    }
    return env.ASSETS.fetch(request);
  },
};
