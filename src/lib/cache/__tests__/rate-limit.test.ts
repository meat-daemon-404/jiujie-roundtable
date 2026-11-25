import { describe, expect, it } from "vitest";
import { checkSlidingWindowLimit } from "../rate-limit";

describe("checkSlidingWindowLimit", () => {
  it("allows up to the configured limit and blocks excess until window slides", () => {
    const key = "test_bucket:1.2.3.4";
    expect(checkSlidingWindowLimit(key, 2, 1000, 100).allowed).toBe(true);
    expect(checkSlidingWindowLimit(key, 2, 1000, 200).allowed).toBe(true);

    const blocked = checkSlidingWindowLimit(key, 2, 1000, 300);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSec).toBe(1);

    // After first request expires at 1100, a new request is allowed again
    expect(checkSlidingWindowLimit(key, 2, 1000, 1150).allowed).toBe(true);
  });
});
