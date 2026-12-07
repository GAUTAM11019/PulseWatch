export const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000";
export function authHeaders() {
  return { Authorization: "Bearer " + localStorage.getItem("token"), "Content-Type": "application/json" };
}
export async function statusRequest(path, { method = "GET", body, signal, publicPage = false } = {}) {
  const response = await fetch(API_URL + "/api/" + path, {
    method, signal, headers: publicPage ? {} : authHeaders(),
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data.message || "Request failed"), { status: response.status });
  return data;
}
