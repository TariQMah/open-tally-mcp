export type TallyErrorCode =
  | "not_running"
  | "wrong_port"
  | "no_company_open"
  | "company_not_open"
  | "tally_exception"
  | "timeout"
  | "connection_lost"
  | "rejected"
  | "not_found"
  | "already_exists"
  | "changed"
  | "unsupported"
  | "invalid";

/** Every failure of this package. `message` is plain English and safe to show to a user. */
export class TallyError extends Error {
  readonly code: TallyErrorCode;
  /** A write was sent and no usable reply came back: look for the entry before sending it again. */
  readonly mayHaveReachedTally: boolean;

  constructor(code: TallyErrorCode, message: string, mayHaveReachedTally = false) {
    super(message);
    this.name = "TallyError";
    this.code = code;
    this.mayHaveReachedTally = mayHaveReachedTally;
  }
}
