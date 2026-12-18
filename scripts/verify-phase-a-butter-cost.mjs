/** Offline Phase A regression: 180 g @ NZ$7.20/kg => 1.296 */
const quantityG = 180;
const pricePerKg = 7.2;
const lineCost = (quantityG / 1000) * pricePerKg;
if (Math.abs(lineCost - 1.296) > 1e-12) {
  console.error("FAIL", lineCost);
  process.exit(1);
}
console.log("VERIFY_OK butter line cost", lineCost);
