/**
 * Bad input from a user-facing screen. The message names the field only, never the value, so it is
 * safe to return to the client. Subclasses let routes map every input error to one 400 response.
 */
export class InputError extends Error {}
