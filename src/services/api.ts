import axios, { AxiosError } from 'axios'

export const API_BASE_URL = ''

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 15000,
})

interface ValidationIssue {
  loc?: Array<string | number>
  msg?: string
}

interface FastApiErrorBody {
  detail?: string | ValidationIssue[]
}

export function extractApiErrorMessage(
  error: unknown,
  fallback = 'Something went wrong. Please try again.',
): string {
  if (error instanceof AxiosError) {
    const data = error.response?.data as FastApiErrorBody | undefined
    if (typeof data?.detail === 'string' && data.detail.trim()) {
      return data.detail
    }
    if (Array.isArray(data?.detail) && data.detail.length > 0) {
      const firstIssue = data.detail[0]
      if (firstIssue?.msg) {
        return firstIssue.msg.replace(/^Value error,\s*/i, '')
      }
    }
    if (error.message) {
      return error.message
    }
  }
  if (error instanceof Error && error.message) {
    return error.message
  }
  return fallback
}
