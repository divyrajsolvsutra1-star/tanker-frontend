export function getApiUrl() {
  const configured = process.env.NEXT_PUBLIC_API_URL?.trim();
  if (configured) return configured;
  if (typeof window !== "undefined") {
    const { protocol, hostname } = window.location;
    if (
      protocol === "http:" &&
      hostname &&
      hostname !== "localhost" &&
      hostname !== "127.0.0.1"
    ) {
      return `http://${hostname}:5000/api`;
    }
  }
  return "http://localhost:5000/api";
}

export const publicEnv = Object.freeze({
  apiUrl: process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:5000/api",
});
