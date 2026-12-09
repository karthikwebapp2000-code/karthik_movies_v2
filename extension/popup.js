let detectedRows = [];

const scanBtn = document.getElementById("scanBtn");
const saveBtn = document.getElementById("saveBtn");
const statusEl = document.getElementById("status");
const apiUrlInput = document.getElementById("apiUrl");

document.querySelectorAll("[data-api]").forEach((btn) => {
  btn.addEventListener("click", () => {
    apiUrlInput.value = btn.getAttribute("data-api") || "https://movie.sendhurpandian.in";
  });
});

scanBtn.addEventListener("click", async () => {
  statusEl.textContent = "Scanning active tab...";
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.id) {
    statusEl.textContent = "No active tab found.";
    return;
  }

  await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    files: ["content.js"],
  });

  chrome.tabs.sendMessage(tab.id, { type: "SCAN_SEATS" }, (res) => {
    if (!res || !Array.isArray(res.rows) || res.rows.length === 0) {
      statusEl.textContent = "No seat grid detected on this page.";
      saveBtn.disabled = true;
      return;
    }
    detectedRows = res.rows;
    statusEl.textContent = `Detected ${res.rows.length} rows, ${res.totalSeats} seats, ${res.totalAisles ?? 0} aisle gaps.`;
    saveBtn.disabled = false;
  });
});

saveBtn.addEventListener("click", async () => {
  const apiUrl = apiUrlInput.value.trim().replace(/\/+$/, "");
  const state = document.getElementById("state").value.trim() || "IN-TN";
  const city = document.getElementById("city").value.trim();
  const area = document.getElementById("area").value.trim();
  const theatreName = document.getElementById("theatreName").value.trim();
  const screenName = document.getElementById("screenName").value.trim() || "Screen 1";
  const soundSpec = document.getElementById("soundSpec").value;
  const projection = document.getElementById("projection").value;

  if (!theatreName || !city) {
    statusEl.textContent = "Theatre Name and City are required.";
    return;
  }

  statusEl.textContent = "Saving screen...";

  try {
    const res = await fetch(`${apiUrl}/api/v1/screens/import`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        theatreName,
        city,
        area: area || undefined,
        state,
        screenName,
        soundSpec,
        projection,
        rows: detectedRows,
      }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      statusEl.textContent = data?.error?.message || `Save failed (${res.status})`;
      return;
    }
    statusEl.textContent = `Saved ${screenName} (${data.capacity} seats) to D1!`;
  } catch (err) {
    statusEl.textContent = err instanceof Error ? err.message : "Network error.";
  }
});
