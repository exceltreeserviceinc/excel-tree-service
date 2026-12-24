const menuButton = document.querySelector(".menu-toggle");
const nav = document.querySelector(".main-nav");
if (menuButton && nav) {
  menuButton.addEventListener("click", () => {
    const open = nav.classList.toggle("open");
    menuButton.setAttribute("aria-expanded", String(open));
    menuButton.setAttribute("aria-label", open ? "Close navigation" : "Open navigation");
  });
}
const year = document.querySelector("#year");
if (year) year.textContent = new Date().getFullYear();

const estimateForm = document.querySelector("#estimate-form");
if (estimateForm) {
  estimateForm.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!estimateForm.reportValidity()) return;
    const data = new FormData(estimateForm);
    const message = [
      "Hi Rafael! I'd like to request a free estimate from Excel Tree Service.",
      "",
      `Name: ${data.get("name")}`,
      `Phone: ${data.get("phone")}`,
      `Property address: ${data.get("address")}`,
      `Service: ${data.get("service")}`,
      `Availability: ${data.get("availability") || "Not specified"}`,
      `Project details: ${data.get("details") || "Not provided"}`,
      "",
      "Please let me know when you may be available. Thank you!"
    ].join("\n");
    const smsUrl = `sms:+19257662265?&body=${encodeURIComponent(message)}`;
    const status = document.querySelector("#form-status");
    status.textContent = "Opening your messaging app. Please review the message and tap Send to contact Rafael.";
    window.location.href = smsUrl;
  });
}
// Keep the new program visible on pages that have not been replaced.
if (nav && !nav.querySelector('a[href="free-wood-chips.html"]')) {
  const link = document.createElement("a");
  link.href = "free-wood-chips.html";
  link.className = "chips-nav";
  link.textContent = "Free Wood Chips";
  nav.insertBefore(link, nav.querySelector('a[href="contact.html"]') || nav.querySelector(".button") || null);
}
const footerExplore = document.querySelector(".footer-grid > div:nth-child(2)");
if (footerExplore && !footerExplore.querySelector('a[href="free-wood-chips.html"]')) {
  const link = document.createElement("a");
  link.href = "free-wood-chips.html";
  link.textContent = "Free wood chips";
  footerExplore.append(link);
}

const chipForm = document.querySelector("#chip-form");
if (chipForm) {
  chipForm.querySelector("button[type=submit]").disabled = false;
  const status = document.querySelector("#chip-status");
  const preview = document.querySelector("#chip-message");
  chipForm.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!chipForm.reportValidity()) return;
    const data = new FormData(chipForm);
    const value = (key) => String(data.get(key) || "").trim() || "Not specified";
    const message = [
      "Hi Rafael! I'd like to request free wood chips and delivery from Excel Tree Service.",
      "",
      "Name: " + value("name"),
      "Phone: " + value("phone"),
      "Delivery address: " + value("address"),
      "Approximate quantity desired: " + value("quantity"),
      "Preferred delivery times: " + value("availability"),
      "Drop-off/access notes: " + value("notes"),
      "",
      "Please let me know if delivery is available. Thank you!"
    ].join("\n");
    preview.value = message;
    document.querySelector("#chip-fallback").hidden = false;
    status.textContent = "Your request is ready. Review and send it in your messaging app.";
    const separator = /iPad|iPhone|iPod/.test(navigator.userAgent) ? "&" : "?";
    window.location.href = "sms:+19257662265" + separator + "body=" + encodeURIComponent(message);
  });
  document.querySelector("#chip-copy").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(preview.value);
      status.textContent = "Request copied. Paste it into a text to Rafael.";
    } catch {
      preview.focus();
      preview.select();
      status.textContent = "Select and copy the prepared request.";
    }
  });
}
