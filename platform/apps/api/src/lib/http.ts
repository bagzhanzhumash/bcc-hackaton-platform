/** Ошибка с HTTP-статусом: app.onError превращает её в JSON { error }. */
export class HttpError extends Error {
  constructor(public status: 400 | 404 | 409 | 422 | 500 | 502, message: string) {
    super(message);
  }
}
