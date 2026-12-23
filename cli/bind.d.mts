export type Scalar = number | string | boolean;
/** Scalar inputs stay strict. Rust return variants are represented by a tag or null. */
export type Outcome =
  | Scalar
  | null
  | { ok: Scalar; err?: never }
  | { err: Scalar; ok?: never };
export type ShadowWarning =
  | "BLOOD_SHADOW_MISMATCH"
  | "BLOOD_SHADOW_ERROR"
  | "BLOOD_SHADOW_SAVE_FAILED";

export interface BindOptions {
  onWarning?: (code: ShadowWarning) => void;
}

/** Use a synchronous scalar signature, such as typeof import("./fees.mjs").shipping. */
export function bind<
  F extends (...args: never[]) => Scalar = (...args: Scalar[]) => Scalar,
>(
  source: string | URL,
  name: string,
  workspace: string | URL,
  options?: BindOptions,
): Promise<
  Parameters<F> extends Scalar[]
    ? (...args: Parameters<F>) => ReturnType<F>
    : never
>;

/** Each row must have the exact arity and types of the approved function. */
export function call(
  directory: string,
  rows: readonly (readonly Scalar[])[],
  gateId?: string,
): Outcome[];
