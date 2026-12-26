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

