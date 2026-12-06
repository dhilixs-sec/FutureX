import axios, { AxiosError, type AxiosRequestConfig } from 'axios'

const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000/api',
  headers: { 'Content-Type': 'application/json' },
  timeout: 20000,
})

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('sentinel_token')
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

api.interceptors.response.use(
  (response) => response,
  (error: AxiosError<{ detail?: string }>) => {
    if (error.response?.status === 401 && localStorage.getItem('sentinel_token')) {
      localStorage.removeItem('sentinel_token')
      window.dispatchEvent(new Event('sentinel:unauthorized'))
    }
    const detail = error.response?.data?.detail
    const message = (typeof detail === 'string' ? detail : null) || error.message || 'The request could not be completed.'
    return Promise.reject(new Error(message))
  },
)

export const http = {
  get: async <T>(path: string, config?: AxiosRequestConfig) => (await api.get<T>(path, config)).data,
  post: async <T>(path: string, body?: unknown) => (await api.post<T>(path, body)).data,
  patch: async <T>(path: string, body?: unknown) => (await api.patch<T>(path, body)).data,
  delete: async (path: string) => api.delete(path),
  download: async (path: string, filename: string) => {
    const response = await api.get<Blob>(path, { responseType: 'blob' })
    const url = URL.createObjectURL(response.data)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = filename
    anchor.click()
    URL.revokeObjectURL(url)
  },
}

export function apiError(error: unknown): string {
  if (error instanceof Error) return error.message
  return 'The request could not be completed.'
}

export type ApiError = ReturnType<typeof apiError>
