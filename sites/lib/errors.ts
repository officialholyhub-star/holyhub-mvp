/** Messages explicitly safe to show to the person submitting a form. */
export class InputError extends Error {
  constructor(message: string, public readonly status = 400) {
    super(message);
    this.name = "InputError";
  }
}
