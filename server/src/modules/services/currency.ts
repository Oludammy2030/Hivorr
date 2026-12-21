import { SERVICES_LAUNCH_CURRENCY } from "@hivorr/shared"

import { ApiError } from "../../common/errors"

/** G0-01 (2026-12-20): services use NGN only; no mixed currency or FX. */
export function assertServicesCurrency(
  currency: string,
): asserts currency is typeof SERVICES_LAUNCH_CURRENCY {
  if (currency !== SERVICES_LAUNCH_CURRENCY) {
    throw new ApiError("VALIDATION_FAILED", "Services use NGN only at launch.", 400)
  }
}
