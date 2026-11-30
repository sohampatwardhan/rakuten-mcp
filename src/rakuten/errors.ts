/**
 * Errors produced while reading the public Rakuten catalog or checking arguments.
 */

/**
 * Stable reason code for a {@link RakutenError}.
 *
 * - `not_found` means the store or category is not in the catalog response.
 * - `bad_request` means Rakuten rejected the query.
 * - `rate_limited` means Rakuten returned HTTP 429 and the retries were used up.
 * - `upstream` means a network failure, a redirect, a 5xx response, or a non-JSON body.
 * - `invalid` means the caller's arguments failed a local check.
 */
export type RakutenErrorCode = "not_found" | "bad_request" | "rate_limited" | "upstream" | "invalid";

/**
 * Failure from the Rakuten client or from local argument checks.
 *
 * @remarks
 * Tool handlers turn this into an MCP tool error. Other exceptions are logged
 * and still returned as tool errors, so a miss does not crash the server.
 */
export class RakutenError extends Error {
  /**
   * Machine-readable reason.
   */
  readonly code: RakutenErrorCode;

  /**
   * HTTP status from Rakuten when the failure came from a response.
   *
   * Absent for local validation failures and for some network errors.
   */
  readonly status?: number;

  /**
   * @param message - Text safe to show to an MCP client.
   * @param code - Reason code.
   * @param status - HTTP status from Rakuten, when there was one.
   */
  constructor(message: string, code: RakutenErrorCode, status?: number) {
    super(message);
    this.name = "RakutenError";
    this.code = code;
    this.status = status;
  }
}
