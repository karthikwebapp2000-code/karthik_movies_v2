function extractSeatGridFromPage() {
  const candidates = Array.from(document.querySelectorAll("div, button, a, span, td")).filter((el) => {
    if (el.children.length > 2) return false;
    const rect = el.getBoundingClientRect();
    const text = (el.textContent || "").trim();
    const isSeatSize = rect.width >= 14 && rect.width <= 46 && rect.height >= 14 && rect.height <= 46;
    const cls = el.className ? el.className.toString().toLowerCase() : "";
    const isSeatLabel =
      /^[0-9]{1,2}$/.test(text) || Boolean(el.getAttribute("data-seat")) || cls.includes("seat");
    return isSeatSize && isSeatLabel && rect.top > 0;
  });

  const avgWidth =
    candidates.length > 0
      ? candidates.reduce((sum, el) => sum + el.getBoundingClientRect().width, 0) / candidates.length
      : 28;

  const rowBuckets = [];
  for (const el of candidates) {
    const rect = el.getBoundingClientRect();
    const midY = rect.top + rect.height / 2;
    const cls = el.className ? el.className.toString() : "";
    const isRecliner = /recliner|vip|sofa|lounger/i.test(cls);
    let bucket = rowBuckets.find((b) => Math.abs(b.midY - midY) < 10);
    if (!bucket) {
      bucket = { midY, items: [] };
      rowBuckets.push(bucket);
    }
    bucket.items.push({ left: rect.left, width: rect.width, type: isRecliner ? 2 : 1 });
  }

  rowBuckets.sort((a, b) => a.midY - b.midY);

  return rowBuckets.map((bucket, idx) => {
    bucket.items.sort((a, b) => a.left - b.left);
    const seats = [];
    for (let i = 0; i < bucket.items.length; i += 1) {
      if (i > 0) {
        const prev = bucket.items[i - 1];
        const gap = bucket.items[i].left - (prev.left + prev.width);
        if (gap > avgWidth * 1.5) {
          seats.push(0);
        }
      }
      seats.push(bucket.items[i].type);
    }
    const label =
      idx < 26 ? String.fromCharCode(65 + idx) : `A${String.fromCharCode(65 + (idx - 26))}`;
    return {
      label,
      elevation: Number((0.2 + idx * 0.28).toFixed(2)),
      seats,
    };
  });
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg && msg.type === "SCAN_SEATS") {
    const rows = extractSeatGridFromPage();
    const totalSeats = rows.reduce((sum, r) => sum + r.seats.filter((s) => s > 0).length, 0);
    const totalAisles = rows.reduce((sum, r) => sum + r.seats.filter((s) => s === 0).length, 0);
    sendResponse({ rows, totalSeats, totalAisles });
  }
});
