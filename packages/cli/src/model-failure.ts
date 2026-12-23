import type { ModelError, ModelErrorCode } from "@prg/core";
import { UserError } from "./errors.js";

const FAILURES: Readonly<Record<ModelErrorCode, readonly [status: number, text: string]>> = {
  route_off: [409, "Calls to the Claude API are off for this repository."],
  no_key: [409, "prg found no API key that it can use. Run: ant auth login. Or set ANTHROPIC_API_KEY and start prg again."],
  key_refused: [409, "The Claude API refused the key, or the key may not use this model."],
  daily_limit: [409, 'The daily limit is reached. You can change "model.dailyTokens" in the settings file.'],
  spend_cap: [429, "The API account has reached its spend limit or has a billing problem. See the Claude Console."],
  rate_limited: [429, "The Claude API limits the rate of requests now. Try again later."],
  overloaded: [503, "The Claude API is overloaded. Try again later."],
  too_large: [
    409,
    'The change is larger than "model.maxContextChars" in the settings file. Raise it, or import a guide from your agent.',
  ],
  busy: [409, "Another call of this kind is still running. Wait for it or stop it."],
  thread_ended: [409, "This thread has ended. Ask again to start a new one."],
  model_unknown: [409, 'The Claude API does not know this model. Check "model.id" in the settings file.'],
  request_refused: [
    409,
    'The Claude API refused the request. Possible causes: a spend limit of your organization, or a model that needs 30-day data retention. For that, set "model.id" to "claude-opus-5-5".',
  ],
  model_refused: [409, "The model declined to answer."],
  check_failed: [409, "The guide did not pass the check. Nothing was stored."],
  moved: [409, "The pull request changed on GitHub. Reload the page."],
  network: [502, "The connection to the Claude API failed or ended early. Try again."],
  api_error: [502, "The Claude API reported an error. Try again later."],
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
