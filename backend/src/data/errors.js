/** Errors raised by the data layer. middleware/errorHandler.js turns them into HTTP responses. */

/** An id (or filter value) with an impossible format. */
export class CastError extends Error {
  constructor(value, path) {
    super(`Invalid value for ${path}: ${value}`);
    this.name = 'CastError';
    this.value = value;
    this.path = path;
  }
}

/** The document does not match its model. `errors` = [{ path, message }]. */
export class ValidationError extends Error {
  constructor(model, errors) {
    super(`${model} validation failed: ${errors.map((e) => `${e.path}: ${e.message}`).join(', ')}`);
    this.name = 'ValidationError';
    this.errors = errors;
  }
}

/** A unique key already exists. */
export class DuplicateKeyError extends Error {
  constructor(model, keyValue) {
    super(`Duplicate key in ${model}: ${JSON.stringify(keyValue)}`);
    this.name = 'DuplicateKeyError';
    this.keyValue = keyValue;
  }
}

/** Someone else changed the document after it was loaded. */
export class VersionError extends Error {
  constructor(model, id) {
    super(`${model} ${id} changed since it was loaded`);
    this.name = 'VersionError';
  }
}
