export function getApiUrl() {
  const configured = process.env.NEXT_PUBLIC_API_URL?.trim();
  if (configured) return configured;
  const port = process.env.NEXT_PUBLIC_API_PORT?.trim() || "5000";
  if (typeof window !== "undefined") {
    const { protocol, hostname } = window.location;
    if (
      protocol === "http:" &&
      hostname &&
      hostname !== "localhost" &&
      hostname !== "127.0.0.1"
    ) {
      return `http://${hostname}:${port}/api`;
    }
  }
  return `http://localhost:${port}/api`;
}

export const publicEnv = Object.freeze({
  apiUrl:
    process.env.NEXT_PUBLIC_API_URL ??
    `http://localhost:${process.env.NEXT_PUBLIC_API_PORT?.trim() || "5000"}/api`,
});
