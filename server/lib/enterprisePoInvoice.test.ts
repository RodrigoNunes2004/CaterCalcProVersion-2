import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";

function buildInvoiceSourceHash(payload: {
  supplierName: string;
  invoiceNumber: string;
  invoiceDate: string;
  lines: Array<{ sku?: string; itemName?: string; qty?: number; unitCost?: number; lineTotal?: number }>;
}) {
  const canonical = {
    supplierName: payload.supplierName.trim().toLowerCase(),
    invoiceNumber: payload.invoiceNumber.trim().toLowerCase(),
    invoiceDate: payload.invoiceDate.slice(0, 10),
    lines: payload.lines
      .map((line) => ({
        sku: String(line.sku || "").trim().toLowerCase(),
        itemName: String(line.itemName || "").trim().toLowerCase(),
        qty: Number(line.qty || 0).toFixed(4),
        unitCost: Number(line.unitCost || 0).toFixed(4),
        lineTotal: Number(line.lineTotal || 0).toFixed(2),
      }))
      .sort((a, b) => `${a.sku}|${a.itemName}`.localeCompare(`${b.sku}|${b.itemName}`)),
  };
  return createHash("sha256").update(JSON.stringify(canonical)).digest("hex");
}

function applyReceiptWithIdempotency(
  currentStock: number,
  incomingQty: number,
  idempotencyKey: string,
  seenKeys: Set<string>
) {
  if (seenKeys.has(idempotencyKey)) {
    return { currentStock, duplicate: true };
  }
  seenKeys.add(idempotencyKey);
  return { currentStock: currentStock + incomingQty, duplicate: false };
}

describe("enterprise PO/invoice safeguards", () => {
  it("produces the same source hash for equivalent invoice uploads", () => {
    const a = buildInvoiceSourceHash({
      supplierName: "Bidfood NZ",
      invoiceNumber: "INV-1001",
      invoiceDate: "2026-11-26T08:00:00.000Z",
      lines: [
        { sku: "A2", itemName: "Butter", qty: 3, unitCost: 7.1, lineTotal: 21.3 },
        { sku: "A1", itemName: "Salmon", qty: 2, unitCost: 40, lineTotal: 80 },
      ],
    });
    const b = buildInvoiceSourceHash({
      supplierName: "  bidfood nz  ",
      invoiceNumber: "inv-1001",
      invoiceDate: "2026-11-26",
      lines: [
        { sku: "a1", itemName: "salmon", qty: 2.0, unitCost: 40.0, lineTotal: 80.0 },
        { sku: "A2", itemName: "Butter", qty: 3.0, unitCost: 7.1, lineTotal: 21.3 },
      ],
    });
    expect(a).toBe(b);
  });

  it("does not increase stock when the same receipt idempotency key is retried", () => {
    const seenKeys = new Set<string>();
    const first = applyReceiptWithIdempotency(2, 3, "receipt-1", seenKeys);
    const second = applyReceiptWithIdempotency(first.currentStock, 3, "receipt-1", seenKeys);
    expect(first.currentStock).toBe(5);
    expect(first.duplicate).toBe(false);
    expect(second.currentStock).toBe(5);
    expect(second.duplicate).toBe(true);
  });
});
