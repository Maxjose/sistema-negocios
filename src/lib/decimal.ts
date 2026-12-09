export function normalizeProductPrice(value: string) {
  const match = /^\+?(\d*)(?:\.(\d*))?(?:e([+-]?\d+))?$/i.exec(value);
  const whole = match?.[1] ?? "";
  const fraction = match?.[2] ?? "";
  const exponent = Number(match?.[3] ?? 0);
  const significant = (whole + fraction).replace(/^0+|0+$/g, "");
  if (match && whole.length + fraction.length > 0 && Number.isSafeInteger(exponent)) {
    if (!significant) return "0";
    const trailingZeros = (whole + fraction).match(/0*$/)?.[0].length ?? 0;
    const decimals = fraction.length - exponent - trailingZeros;
    if (decimals <= 4 && significant.length - decimals <= 12) {
      if (decimals <= 0) return significant + "0".repeat(-decimals);
      const digits = significant.padStart(decimals + 1, "0");
      return digits.slice(0, -decimals) + "." + digits.slice(-decimals);
    }
  }
  return null;
}

export function decimalUnits(amount: number | string, places: number) {
  if (typeof amount === "number") {
    // Large integral amounts use exponent notation in toFixed.
    if (Math.abs(amount) >= 1e21) return BigInt(amount) * BigInt(10 ** places);
    return BigInt(amount.toFixed(places).replace(".", ""));
  }
  const [whole, fraction = ""] = amount.split(".");
  return BigInt(whole + fraction.padEnd(places, "0"));
}
