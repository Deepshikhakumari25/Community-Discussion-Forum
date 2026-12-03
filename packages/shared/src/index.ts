export type ApiError = {
  statusCode: number;
  message: string | string[];
};

export type Page<T> = {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  hasMore: boolean;
};
