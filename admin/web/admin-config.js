// Same origin when served by FastAPI; support the legacy local frontend server.
const local = ["localhost", "127.0.0.1"].includes(location.hostname);
export const adminConfig = {
  apiBaseUrl: local && location.port !== "8000" ? "http://127.0.0.1:8000" : "",
  requestTimeoutMs: 20000,
};
