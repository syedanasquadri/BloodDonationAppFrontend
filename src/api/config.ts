const envUrl = process.env.EXPO_PUBLIC_API_URL;
// 192.168.2.106 is the phone's own IP address, not the backend server.
// With USB and adb reverse, localhost:3000 routes directly to the computer backend.
export const API_URL =
  envUrl && !envUrl.includes("192.168.2.106")
    ? envUrl
    : "http://localhost:3000";