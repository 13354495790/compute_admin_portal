import axios from 'axios';

import { API_BASE_URL } from '@/config/env';

export class ApiError extends Error {
  public readonly status?: number;

  constructor(message: string, status?: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

const http = axios.create({
  baseURL: API_BASE_URL,
  timeout: 10000,
  headers: {
    'Content-Type': 'application/json',
  },
});

http.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status as number | undefined;
    const message =
      (error.response?.data?.message as string | undefined) || error.message || '请求失败，请稍后重试';
    return Promise.reject(new ApiError(message, status));
  },
);

export default http;
