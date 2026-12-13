export class DraftError extends Error {
  constructor(
    message: string,
    readonly status = 400,
    readonly data: object = {},
  ) {
    super(message);
  }
}
