import type { ModelError, ModelErrorCode } from "@prg/core";
import { UserError } from "./errors.js";

const FAILURES: Readonly<Record<ModelErrorCode, readonly [status: number, text: string]>> = {
  route_off: [409, "Live model calls are off for this repository."],
  no_key: [409, "prg found no API key that it can use. Set the key of this writer on the machine where prg runs. Then start prg again."],
  key_refused: [409, "The provider refused the key or the sign-in, or it may not use this model."],
  daily_limit: [409, 'The daily limit is reached. You can change "model.dailyTokens" in the settings file.'],
  spend_cap: [429, "The account has reached its spend limit or has a billing problem. See the billing page of the provider."],
  rate_limited: [429, "The provider limits the rate of requests now. Try again later."],
  overloaded: [503, "The provider is overloaded. Try again later."],
  too_large: [
    409,
    'The change is larger than "model.maxContextChars" in the settings file. Raise it, or import a guide from your agent.',
  ],
  busy: [409, "Another call of this kind is still running. Wait for it or stop it."],
  thread_ended: [409, "This thread has ended. Ask again to start a new one."],
  model_unknown: [409, 'The provider does not know this model. For Claude, check "model.id" in the settings file.'],
  request_refused: [
    409,
    "The provider refused the request. Possible causes: a spend limit of your organization, or a model that your account may not use.",
  ],
  model_refused: [409, "The model declined to answer."],
  check_failed: [409, "The guide did not pass the check. Nothing was stored."],
  moved: [409, "The pull request changed on GitHub. Reload the page."],
  writer_changed: [409, "The writer of this repository changed. Nothing was sent. Reload the page."],
  writer_not_ready: [409, "This writer is not ready. Nothing was sent. Check its sign-in or its key on the machine where prg runs."],
  timed_out: [504, "The writer did not finish in time, and prg stopped it. The provider may still count the call."],
  network: [502, "The connection to the provider failed or ended early. Try again."],
  api_error: [502, "The provider reported an error. Try again later."],
};

export class ModelRefusal extends UserError {
  constructor(
    readonly code: ModelErrorCode,
    message: string,
  ) {
    super(message);
  }

  view(): ModelError {
    return { code: this.code, error: this.message };
  }
}

export class ModelFailure extends Error {
  override readonly name = "ModelFailure";

  constructor(
    readonly code: ModelErrorCode,
    readonly retryAfterSeconds?: number,
    readonly problems?: readonly string[],
    readonly mayBeBilled = false,
  ) {
    super(code);
  }

  get status(): number {
    return FAILURES[this.code][0];
  }

  view(): ModelError {
    const { code, retryAfterSeconds, problems } = this;
    return {
      code,
      error: FAILURES[code][1],
      ...(retryAfterSeconds === undefined ? {} : { retryAfterSeconds }),
      ...(problems === undefined ? {} : { problems }),
    };
  }
}
