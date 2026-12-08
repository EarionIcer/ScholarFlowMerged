import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';

declare module 'axios' {
  interface AxiosRequestConfig {
    /**
     * Retry this request once (after ~1s) if it fails with a network error,
     * a timeout, or a 502/503/504. GET requests always get this; set it only on
     * writes that are safe to repeat (the server ends in the same state if the
     * first attempt actually went through).
     */
    retryOnce?: boolean;
  }
}

export const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';

// Render's free plan sleeps after inactivity, so the first request after a
// pause can take a while; 20s covers that without leaving users waiting forever.
const DEFAULT_TIMEOUT_MS = 20000;
// Writes that do real work (Google Sheets sync/import, report data, AI) can
// legitimately run longer than the default.
const LONG_TIMEOUT_MS = 120000;
const LONG_REQUEST =
  /(\/sync(\/|\?|$)|\/resync-sheets|\/import|\/connect-sheet|\/preview-sheet|\/export\/generate|\/create-wbs-template|\/ai\/)/;

const RETRY_DELAY_MS = 1000;
const RETRY_STATUSES = new Set([502, 503, 504]);

export const apiClient = axios.create({
  baseURL: `${API_URL}/api`,
  timeout: DEFAULT_TIMEOUT_MS,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Add auth token to requests
apiClient.interceptors.request.use((config) => {
  if (typeof window !== 'undefined') {
    const token = localStorage.getItem('token');
    const authToken = localStorage.getItem('auth_token');

    // Proactive synchronization
    if (token && !authToken) {
      localStorage.setItem('auth_token', token);
    } else if (!token && authToken) {
      localStorage.setItem('token', authToken);
    }

    const activeToken = token || authToken;
    if (activeToken) {
      config.headers.Authorization = `Bearer ${activeToken}`;
    }
  }

  const method = (config.method || 'get').toLowerCase();
  const isUpload = typeof FormData !== 'undefined' && config.data instanceof FormData;
  if (config.timeout === DEFAULT_TIMEOUT_MS && method !== 'get' && (isUpload || LONG_REQUEST.test(config.url || ''))) {
    config.timeout = LONG_TIMEOUT_MS;
  }
  return config;
});

/** Network error, timeout (no response at all) or a gateway error from the host. */
function isTransientFailure(error: AxiosError): boolean {
  if (axios.isCancel(error)) return false;
  if (!error.response) return true;
  return RETRY_STATUSES.has(error.response.status);
}

// Handle response errors
apiClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    // Retry once: GETs, plus writes explicitly marked retryOnce. Never 4xx,
    // never a second time.
    const config = error.config as (InternalAxiosRequestConfig & { _retried?: boolean }) | undefined;
    if (config && !config._retried && isTransientFailure(error)) {
      const method = (config.method || 'get').toLowerCase();
      if (method === 'get' || config.retryOnce) {
        config._retried = true;
        await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
        return apiClient(config);
      }
    }

    if (error.response?.status === 401) {
      // 401 = token expired or invalid → clear session and redirect
      // Note: 403 is NOT handled here — it means "forbidden for this resource"
      // (e.g. no Google token for Drive/Sheets) and should be handled by components
      if (typeof window !== 'undefined') {
        localStorage.removeItem('token');
        localStorage.removeItem('auth_token');
        localStorage.removeItem('scholar_profile');
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);

/**
 * Turns a failed request into a short message a user can act on.
 * - No response (server down, offline, timeout): connection message.
 * - 4xx: the server's own explanation when it gave one.
 * - 5xx or anything else: the caller's fallback.
 */
export function getErrorMessage(err: unknown, fallback = "Something went wrong. Please try again."): string {
  if (axios.isAxiosError(err)) {
    if (!err.response) {
      if (err.code === 'ECONNABORTED' || err.code === 'ETIMEDOUT') {
        return 'The server took too long to respond. Please try again.';
      }
      return "Couldn't reach the server. Check your connection and try again.";
    }
    const data: any = err.response.data;
    if (err.response.status < 500) {
      const msg = data?.message || data?.error;
      if (typeof msg === 'string' && msg.trim()) return msg;
    }
  }
  return fallback;
}

export default apiClient;
