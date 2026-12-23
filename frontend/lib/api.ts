const configuredApiUrl = process.env.NEXT_PUBLIC_API_URL?.trim() ?? "";
export const API_URL = configuredApiUrl.replace(/\/+$/, "");
export const MEDIA_ORIGIN = API_URL.replace(/\/api$/i, "");

export type User = { email: string; full_name: string; department: string };
export type SampleMessage = { label: string; channel: string; text: string };
export type DashboardStats = {
  messages_total: number;
  approved_records_total: number;
  injection_flagged_total: number;
  by_status: Record<string, number>;
  by_department: Record<string, number>;
};
export type DraftRecord = {
  id: number | string;
  department: string;
  status: string;
  summary: string;
  extracted_text: string;
  input_type: string;
  media_path: string | null;
  payload_json: Record<string, unknown> | string | null;
  missing_fields?: string[] | null;
  tool_trace_json?: { tool: string; args: unknown; result?: { summary?: string } }[] | null;
  injection_flagged: boolean;
  injection_reason?: string | null;
  followup_question?: string | null;
};

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "ApiError";
  }
}

function readStorage(key: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function getToken(): string | null {
  return readStorage("token");
}

export function saveAuth(token: string, user: User): void {
  window.localStorage.setItem("token", token);
  window.localStorage.setItem("user", JSON.stringify(user));
}

export function clearAuth(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem("token");
  window.localStorage.removeItem("user");
}

export function getStoredUser(): User | null {
  const raw = readStorage("user");
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (
      typeof value === "object" &&
      value !== null &&
      "email" in value &&
      typeof value.email === "string" &&
      "full_name" in value &&
      typeof value.full_name === "string" &&
      "department" in value &&
      typeof value.department === "string"
    ) {
      return {
        email: value.email,
        full_name: value.full_name,
        department: value.department,
      };
    }
  } catch {
    clearAuth();
  }
  return null;
}

export function mediaUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  return `${MEDIA_ORIGIN}${path.startsWith("/") ? path : `/${path}`}`;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (!API_URL) {
    throw new Error("NEXT_PUBLIC_API_URL is not configured. Set it to your backend API URL.");
  }

  const headers = new Headers(init.headers);
  const token = getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (typeof init.body === "string") headers.set("Content-Type", "application/json");

  const response = await fetch(`${API_URL}${path}`, { ...init, headers });
  const body = await response.text();
  let data: unknown = null;
  if (body) {
    try {
      data = JSON.parse(body);
    } catch {
      if (response.ok) throw new Error("The API returned an invalid JSON response.");
    }
  }

  if (!response.ok) {
    const detail =
      typeof data === "object" && data !== null && "detail" in data && typeof data.detail === "string"
        ? data.detail
        : typeof data === "object" && data !== null && "message" in data && typeof data.message === "string"
          ? data.message
          : `Request failed (${response.status})`;
    throw new ApiError(detail, response.status);
  }
  return data as T;
}

export function loginRequest(email: string, password: string): Promise<{ access_token: string; user: User }> {
  return request("/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
}

export function fetchCurrentUser(): Promise<User> {
  return request("/auth/me");
}

export function fetchSamples(): Promise<SampleMessage[]> {
  return request("/samples");
}

export function submitToInbox(formData: FormData): Promise<Record<string, unknown>> {
  return request("/inbox", { method: "POST", body: formData });
}

export function resetChat(conversationId?: string | null): Promise<unknown> {
  return request("/chat/reset", {
    method: "POST",
    body: JSON.stringify(conversationId ? { conversation_id: conversationId } : {}),
  });
}

export function fetchConversation(conversationId: string): Promise<unknown> {
  return request(`/chat/${encodeURIComponent(conversationId)}`);
}

export async function fetchDrafts(department?: string, status?: string): Promise<DraftRecord[]> {
  const query = new URLSearchParams();
  if (department) query.set("department", department);
  if (status) query.set("status", status);
  const suffix = query.size ? `?${query.toString()}` : "";
  return request(`/drafts${suffix}`);
}

export function fetchDraft(id: DraftRecord["id"]): Promise<DraftRecord> {
  return request(`/drafts/${encodeURIComponent(String(id))}`);
}

export function updateDraft(id: DraftRecord["id"], payload: Record<string, unknown>): Promise<unknown> {
  return request(`/drafts/${encodeURIComponent(String(id))}`, {
    method: "PATCH",
    body: JSON.stringify({ payload }),
  });
}

export function approveDraft(id: DraftRecord["id"], payload: Record<string, unknown>): Promise<unknown> {
  return request(`/drafts/${encodeURIComponent(String(id))}/approve`, {
    method: "POST",
    body: JSON.stringify({ payload }),
  });
}

export function rejectDraft(id: DraftRecord["id"], reason: string): Promise<unknown> {
  return request(`/drafts/${encodeURIComponent(String(id))}/reject`, {
    method: "POST",
    body: JSON.stringify({ reason }),
  });
}

export function fetchStats(): Promise<DashboardStats> {
  return request("/stats");
}
