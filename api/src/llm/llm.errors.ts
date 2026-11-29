export class LlmUnavailableError extends Error {
  constructor(options?: ErrorOptions) {
    super('The language model is unavailable', options);
    this.name = 'LlmUnavailableError';
  }
}
