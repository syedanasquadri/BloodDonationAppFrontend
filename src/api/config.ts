const envUrl = process.env.EXPO_PUBLIC_API_URL?.trim();
const PRODUCTION_API_URL =
  "https://blooddonationappbackend-production.up.railway.app";

// 192.168.2.106 is the phone's own IP address, not the backend server.
// With USB and adb reverse, localhost:3000 routes directly to the computer backend.
export const API_URL =
  envUrl && !envUrl.includes("192.168.2.106")
    ? envUrl
    : __DEV__
      ? "http://localhost:3000"
      : PRODUCTION_API_URL;