export class HttpError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(statusCode: number, code: string, message: string = code) {
    super(message);
    this.name = 'HttpError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

// Raised when a repository write loses a race against a concurrent request.
// The HTTP layer turns it into a 409 so the client can retry.
export class ConditionalCheckFailedError extends Error {
  constructor(message = 'Conditional check failed') {
    super(message);
    this.name = 'ConditionalCheckFailedError';
  }
}
