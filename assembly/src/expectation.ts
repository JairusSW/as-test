import { visualize } from "../util/helpers";
import { failFuzzIteration } from "./fuzz";
import { IndexedCases, Suite } from "./suite";
import { Tests } from "./tests";
import { namedSnapshotKey, nextUnnamedSnapshotKey, snapshotKey } from "..";
import {
  sendAssertionFailure,
  sendWarning,
  snapshotAssert,
} from "../util/wipc";
import { reflectEquals } from "./reflect";
import { stringify, escape } from "./stringify";

let warnedToThrowDisabled = false;
let warnedSafeStringifyMissing = false;

function safeStringify<T>(value: T): string {
  if (
    isManaged<T>() &&
    !warnedSafeStringifyMissing &&
    changetype<usize>(value) != 0 &&
    !isString<T>() &&
    !isArray<T>()
  ) {
    // @ts-expect-error: warn only when nothing serializes it — no user `toJSON` and no transform-generated `__AS_TEST_TO_JSON` → renders as a `<TypeName>` placeholder.
    if (!isDefined(value.toJSON) && !isDefined(value.__AS_TEST_TO_JSON)) {
      sendWarning(
        "Class " +
          nameof<T>() +
          " has no toJSON(): string method. Report values render as a `<" +
          nameof<T>() +
          ">` placeholder. Add toJSON() returning a JSON string to serialize.",
      );
      warnedSafeStringifyMissing = true;
    }
  }
  return stringify<T>(value);
}

export class Expectation<T> extends Tests {
  public verdict: string = "none";
  public right: string = "null";
  public left: string = "null";

  private _left: T;

  // @ts-expect-error: used internally
  private _right: u64 = 0;

  private _not: boolean = false;

  private _skip: boolean = false;

  private _message: string = "";

  private _snapshotKey: string = "";

  private _location: string = "";

  constructor(
    left: T,
    message: string = "",
    snapshotKey: string = "",
    location: string = "",
    private owner: Suite | null = null,
  ) {
    super();
    this._left = left;
    this._message = message;
    this._snapshotKey = snapshotKey;
    this._location = location;
    this.location = location;
  }

  private key(): string {
    return this._snapshotKey.length
      ? this._snapshotKey
      : snapshotKey(this.owner);
  }

  get not(): Expectation<T> {
    this._not = true;
    return this;
  }

  skip(): Expectation<T> {
    this._skip = true;
    return this;
  }

  /**
   * Asserts that a custom predicate holds. Accepts either a bool or a
   * `() => bool` lambda. Useful when the verdict isn't expressible via the
   * built-in matchers — e.g. delegating to a hand-written comparator.
   *
   *   expect(x).where(x > 0 && x < 10);
   *   expect(actual).where((): bool => deepEqual(GLOBAL_A, GLOBAL_B));
   *
   * Chains with other matchers as an independent assertion:
   *
   *   expect(7).toBe(7).where((): bool => isFresh());
   *
   * Note: AssemblyScript does not implement closures, so the lambda cannot
   * capture local variables from the enclosing scope. Use the bool form when
   * the predicate references locals, or refer to module-level values from
   * inside the lambda.
   */
  where<W>(predicate: W, message: string = ""): Expectation<T> {
    let passed: bool;
    if (isFunction<W>()) {
      passed = (predicate as () => bool)();
    } else {
      // @ts-ignore: W is a bool-compatible primitive in this branch
      passed = predicate as bool;
    }
    this._resolve(
      passed,
      "where",
      q(passed ? "true" : "false"),
      q("true"),
      message,
    );
    return this;
  }

  private _resolve(
    passed: bool,
    instr: string,
    left: string,
    right: string,
    message: string = "",
  ): void {
    if (this._skip) {
      if (this.verdict == "fail") return;
      this.verdict = "skip";
      this.instr = instr;
      this.left = left;
      this.right = right;
      this.message = "";
      this._not = false;
      return;
    }
    const isFail = this._not ? passed : !passed;
    const resolvedMessage = message.length ? message : this._message;
    // When matchers chain, later ones must not overwrite an earlier failure's
    // recorded state — otherwise a passing matcher after a failed one would
    // flip the suite's verdict back to "ok". Each matcher still fires its own
    // IPC failure independently below.
    if (this.verdict != "fail") {
      this.verdict = isFail ? "fail" : "ok";
      this.instr = instr;
      this.left = left;
      this.right = right;
      this.message = isFail ? resolvedMessage : "";
    }
    if (isFail) {
      // @ts-ignore: fuzz runs return aggregate failures in their final report.
      if (isDefined(AS_TEST_FUZZ)) {
        failFuzzIteration(instr, left, right, resolvedMessage);
      } else {
        const parent = this.owner ? this.owner!.parent : null;
        const indexed = parent ? parent.indexed : null;
        if (
          !indexed ||
          indexed.detailedFailures < IndexedCases.failureDetailLimit
        ) {
          sendAssertionFailure(this.key(), instr, left, right, resolvedMessage);
        }
      }
    }
    this._not = false;
  }

  /**
   * Tests if a == null
   */
  toBeNull(message: string = ""): Expectation<T> {
    const passed =
      (isNullable<T>() && changetype<usize>(this._left) == 0) ||
      (isInteger<T>() && nameof<T>() == "usize" && this._left == 0);

    // @ts-ignore
    store<T>(changetype<usize>(this), null, offsetof<Expectation<T>>("_right"));
    this._resolve(
      passed,
      "toBeNull",
      visualize<T>(this._left),
      visualize<T>(
        load<T>(changetype<usize>(this), offsetof<Expectation<T>>("_right")),
      ),
      message,
    );
    return this;
  }

  /**
   * Tests if a > b
   */
  toBeGreaterThan(value: T, message: string = ""): Expectation<T> {
    if (!isInteger<T>() && !isFloat<T>())
      ERROR("toBeGreaterThan() can only be used on number types!");

    store<T>(
      changetype<usize>(this),
      value,
      offsetof<Expectation<T>>("_right"),
    );
    this._resolve(
      this._left > value,
      "toBeGreaterThan",
      visualize<T>(this._left),
      visualize<T>(
        load<T>(changetype<usize>(this), offsetof<Expectation<T>>("_right")),
      ),
      message,
    );
    return this;
  }

  /**
   * Tests if a >= b
   */
  toBeGreaterOrEqualTo(value: T, message: string = ""): Expectation<T> {
    if (!isInteger<T>() && !isFloat<T>())
      ERROR("toBeGreaterOrEqualTo() can only be used on number types!");

    store<T>(
      changetype<usize>(this),
      value,
      offsetof<Expectation<T>>("_right"),
    );
    this._resolve(
      this._left >= value,
      "toBeGreaterThanOrEqualTo",
      visualize<T>(this._left),
      visualize<T>(
        load<T>(changetype<usize>(this), offsetof<Expectation<T>>("_right")),
      ),
      message,
    );
    return this;
  }

  /**
   * Tests if a < b
   */
  toBeLessThan(value: T, message: string = ""): Expectation<T> {
    if (!isInteger<T>() && !isFloat<T>())
      ERROR("toBeLessThan() can only be used on number types!");

    store<T>(
      changetype<usize>(this),
      value,
      offsetof<Expectation<T>>("_right"),
    );
    this._resolve(
      this._left < value,
      "toBeLessThan",
      visualize<T>(this._left),
      visualize<T>(
        load<T>(changetype<usize>(this), offsetof<Expectation<T>>("_right")),
      ),
      message,
    );
    return this;
  }

  /**
   * Tests if a <= b
   */
  toBeLessThanOrEqualTo(value: T, message: string = ""): Expectation<T> {
    if (!isInteger<T>() && !isFloat<T>())
      ERROR("toBeLessThanOrEqualTo() can only be used on number types!");

    store<T>(
      changetype<usize>(this),
      value,
      offsetof<Expectation<T>>("_right"),
    );
    this._resolve(
      this._left <= value,
      "toBeLessThanOrEqualTo",
      visualize<T>(this._left),
      visualize<T>(
        load<T>(changetype<usize>(this), offsetof<Expectation<T>>("_right")),
      ),
      message,
    );
    return this;
  }

  /**
   * Tests if a is string
   */
  toBeString(message: string = ""): Expectation<T> {
    this._resolve(
      isString<T>(),
      "toBeString",
      q(nameof<T>()),
      q("string"),
      message,
    );
    return this;
  }

  /**
   * Tests if a is boolean
   */
  toBeBoolean(message: string = ""): Expectation<T> {
    this._resolve(
      isBoolean<T>(),
      "toBeBoolean",
      q(nameof<T>()),
      q("boolean"),
      message,
    );
    return this;
  }

  /**
   * Tests if a is array
   */
  toBeArray(message: string = ""): Expectation<T> {
    this._resolve(
      isArray<T>(),
      "toBeArray",
      q(nameof<T>()),
      q("Array<any>"),
      message,
    );
    return this;
  }

  /**
   * Tests if a is number
   */
  toBeNumber(message: string = ""): Expectation<T> {
    this._resolve(
      isFloat<T>() || isInteger<T>(),
      "toBeNumber",
      q(nameof<T>()),
      q("number"),
      message,
    );
    return this;
  }

  /**
   * Tests if a is integer
   */
  toBeInteger(message: string = ""): Expectation<T> {
    this._resolve(
      isInteger<T>(),
      "toBeInteger",
      q(nameof<T>()),
      q("integer"),
      message,
    );
    return this;
  }

  /**
   * Tests if a is float
   */
  toBeFloat(message: string = ""): Expectation<T> {
    this._resolve(
      isFloat<T>(),
      "toBeFloat",
      q(nameof<T>()),
      q("float"),
      message,
    );
    return this;
  }

  /**
   * Tests if a is finite
   */
  toBeFinite(message: string = ""): Expectation<T> {
    // @ts-ignore
    const passed = (isFloat<T>() || isInteger<T>()) && isFinite(this._left);
    this._resolve(passed, "toBeFinite", q("Infinity"), q("Finite"), message);
    return this;
  }

  /**
   * Tests if a value is truthy
   */
  toBeTruthy(message: string = ""): Expectation<T> {
    this._resolve(
      isTruthy<T>(this._left),
      "toBeTruthy",
      q("falsy"),
      q("truthy"),
      message,
    );
    return this;
  }

  /**
   * Tests if a value is falsy
   */
  toBeFalsy(message: string = ""): Expectation<T> {
    this._resolve(
      !isTruthy<T>(this._left),
      "toBeFalsy",
      q("truthy"),
      q("falsy"),
      message,
    );
    return this;
  }

  /**
   * Tests if a floating-point number is close to expected
   */
  // prettier-ignore
  toBeCloseTo(expected: T, precision: i32 = 2, message: string = ""): Expectation<T> {
    if (!isFloat<T>() && !isInteger<T>())
      ERROR("toBeCloseTo() can only be used on number types!");
    const factor = Math.pow(10, precision as f64);
    const delta = Math.abs((this._left as f64) - (expected as f64));
    const passed = delta < 0.5 / factor;
    this._resolve(
      passed,
      "toBeCloseTo",
      visualize<T>(this._left),
      visualize<T>(expected),
      message,
    );
    return this;
  }

  /**
   * Tests if a string contains substring
   */
  toMatch(value: string, message: string = ""): Expectation<T> {
    if (!isString<T>()) ERROR("toMatch() can only be used on string types!");
    // @ts-ignore
    const passed = this._left.indexOf(value) >= 0;
    // @ts-ignore
    this._resolve(
      passed,
      "toMatch",
      q(this._left as string),
      q(value),
      message,
    );
    return this;
  }

  /**
   * Tests if a string starts with the provided prefix.
   */
  toStartWith(value: string, message: string = ""): Expectation<T> {
    if (!isString<T>())
      ERROR("toStartWith() can only be used on string types!");
    // @ts-ignore
    const left = this._left as string;
    const passed = left.indexOf(value) == 0;
    this._resolve(passed, "toStartWith", q(left), q(value), message);
    return this;
  }

  /**
   * Tests if a string ends with the provided suffix.
   */
  toEndWith(value: string, message: string = ""): Expectation<T> {
    if (!isString<T>()) ERROR("toEndWith() can only be used on string types!");
    // @ts-ignore
    const left = this._left as string;
    const idx = left.lastIndexOf(value);
    const passed = idx >= 0 && idx + value.length == left.length;
    this._resolve(passed, "toEndWith", q(left), q(value), message);
    return this;
  }

  /**
   * Tests if an array has length x
   */
  toHaveLength(value: i32, message: string = ""): Expectation<T> {
    // @ts-ignore
    const leftLen = this._left.length as i32;
    // @ts-ignore
    const passed = isArray<T>() && leftLen == value;
    this._resolve(
      passed,
      "toHaveLength",
      leftLen.toString(),
      value.toString(),
      message,
    );
    return this;
  }

  /**
   * Tests if an array or string contains a value
   */
  // @ts-ignore
  toContain(value: valueof<T>, message: string = ""): Expectation<T> {
    if (isString<T>()) {
      // @ts-ignore
      const left = this._left as string;
      // @ts-ignore
      const needle = value as string;
      const passed = left.indexOf(needle) >= 0;
      this._resolve(passed, "toContain", q(left), q(needle), message);
      return this;
    }

    if (isArray<T>()) {
      // @ts-ignore
      const passed = this._left.includes(value);
      this._resolve(
        passed,
        "toContain",
        safeStringify<T>(this._left),
        safeStringify<valueof<T>>(value),
        message,
      );
      return this;
    }

    ERROR("toContain() can only be used on string and array types!");
    return this;
  }

  /**
   * Alias for toContain().
   */
  // @ts-ignore
  toContains(value: valueof<T>, message: string = ""): Expectation<T> {
    return this.toContain(value, message);
  }

  /**
   * Tests if serialized value matches stored snapshot.
   */
  toMatchSnapshot(name: string = "", message: string = ""): Expectation<T> {
    let key = name.length
      ? namedSnapshotKey(this.key(), name)
      : nextUnnamedSnapshotKey(this.key());

    const actual = safeStringify<T>(this._left);
    const res = snapshotAssert(key, actual);
    this._resolve(res.ok, "toMatchSnapshot", actual, res.expected, message);
    return this;
  }

  /**
   * Invokes the wrapped function inside a try/catch and asserts it threw.
   * Requires the try-as feature (`--enable try-as`).
   *
   *   expect((): void => { throw new Error("boom"); }).toThrow();
   *
   * The value passed to `expect()` must be a `() => void` callback — calling
   * `.toThrow()` on a non-function value records a failure that explains the
   * usage.
   */
  toThrow(message: string = ""): Expectation<T> {
    // @ts-ignore
    if (!isDefined(AS_TEST_TRY_AS)) {
      if (!warnedToThrowDisabled) {
        sendWarning(
          "toThrow() requires the try-as feature. Enable with --enable try-as.",
        );
        warnedToThrowDisabled = true;
      }
      this._resolve(true, "toThrow", q("disabled"), q("disabled"), message);
      return this;
    }

    if (!isFunction<T>()) {
      this._resolve(
        false,
        "toThrow",
        q("non-function"),
        q("() => void"),
        message.length
          ? message
          : "toThrow() requires a function: expect((): void => { ... }).toThrow()",
      );
      return this;
    }

    // try-as rewrites the throw inside the callback to bump
    // __ExceptionState.Failures and return early from the arrow. We never
    // wrap the call in try/catch here because try-as's source linker does not
    // follow chained method calls (`expect(...).toThrow()`) and so it would
    // not rewrite a `try` placed in this method body. Compare the failure
    // counter before/after instead and consume any failure we observed.
    // @ts-ignore: __ExceptionState is provided by the try-as transform
    const beforeFailures = __ExceptionState.Failures;
    // @ts-ignore: guarded by isFunction<T>() above
    (this._left as () => void)();
    // @ts-ignore
    const threw = __ExceptionState.Failures > beforeFailures;
    if (threw) {
      // @ts-ignore
      __ExceptionState.Failures = beforeFailures;
    }
    this._resolve(
      threw,
      "toThrow",
      q(threw ? "threw" : "did not throw"),
      q("throws"),
      message,
    );
    return this;
  }

  /**
   * Tests for equality
   */
  toBe(equals: T, message: string = ""): Expectation<T> {
    // Deep structural equality for managed values; `===` semantics for
    // primitives and strings (reflectEquals does the dispatch).
    // `toEqual` is kept below as a Jest-familiarity alias.
    const passed = reflectEquals<T>(this._left, equals, [], false);
    this._resolve(
      passed,
      "toBe",
      safeStringify<T>(this._left),
      safeStringify<T>(equals),
      message,
    );
    return this;
  }

  /**
   * Alias of `toBe` retained for Jest familiarity.
   */
  toEqual(equals: T, message: string = ""): Expectation<T> {
    return this.toBe(equals, message);
  }

  /**
   * Like `toBe` but also requires the runtime type (rtId) of the
   * operands to match for managed values.
   */
  toStrictEqual(equals: T, message: string = ""): Expectation<T> {
    const passed = reflectEquals<T>(this._left, equals, [], true);
    this._resolve(
      passed,
      "toStrictEqual",
      safeStringify<T>(this._left),
      safeStringify<T>(equals),
      message,
    );
    return this;
  }
}

function isTruthy<T>(value: T): bool {
  if (isBoolean<T>()) {
    return value as bool;
  }
  if (isString<T>()) {
    // @ts-ignore
    return (value as string).length > 0;
  }
  if (isInteger<T>()) {
    return value != 0;
  }
  if (isFloat<T>()) {
    return value != 0.0 && !isNaN(value as f64);
  }
  if (isNullable<T>()) {
    return changetype<usize>(value) != 0;
  }
  return true;
}

function q(value: string): string {
  return escape(value);
}
