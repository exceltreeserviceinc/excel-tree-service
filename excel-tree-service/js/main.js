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
  const status = document.querySelector("#form-status");
  const submit = estimateForm.querySelector('button[type="submit"]');
  const textLink = document.querySelector("#estimate-text");
  const confirmation = document.querySelector("#estimate-confirmation");
  const fields = ["name", "phone", "email", "address", "city", "zip", "service", "availability", "details"];
  let token = "", widget, busy = false, saved = false, test = false, submissionError = false;
  const sync = () => { submit.disabled = busy || saved || !token; };
  const updateText = (data) => {
    const message = [
      (test ? "[TEST] " : "") + "Hi Rafael! I'd like to request a free estimate from Excel Tree Service.",
      "", "Name: " + data.name, "Phone: " + data.phone,
      "Email: " + (data.email || "Not provided"),
      "Property address: " + data.address + ", " + data.city + ", CA " + data.zip, "Service: " + data.service,
      "Availability: " + (data.availability || "Not specified"),
      "Project details: " + (data.details || "Not provided"), "",
      "Please let me know when you may be available. Thank you!"
    ].join("\n");
    textLink.href = "sms:+19257662265?&body=" + encodeURIComponent(message);
  };
  function resetVerification() {
    token = "";
    if (widget !== undefined && window.turnstile) window.turnstile.reset(widget);
    sync();
  }
  async function init() {
    try {
      status.textContent = "Loading verification…";
      const r = await fetch("/api/estimates/config", {cache:"no-store"});
      const config = await r.json();
      if (!r.ok || !config.siteKey) throw Error();
      test = config.test === true;
      const banner = document.querySelector("#estimate-test-banner");
      if (banner && !test) banner.hidden = true;
      const script = document.createElement("script");
      script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      script.async = true;
      script.onload = () => {
        widget = window.turnstile.render("#estimate-verification", {
          sitekey: config.siteKey, action: "estimate_request",
          callback: value => { token = value; if (!busy && !saved && !submissionError) status.textContent = ""; sync(); },
          "expired-callback": () => { token = ""; sync(); },
          "error-callback": () => { token = ""; if (!submissionError) status.textContent = "Verification unavailable. Please refresh or call Rafael."; sync(); }
        });
      };
      script.onerror = () => { status.textContent = "Verification unavailable. Please refresh or call Rafael."; };
      document.head.append(script);
    } catch {
      status.textContent = "Online requests are temporarily unavailable. Please call or text Rafael at (925) 766-2265.";
    }
  }
  estimateForm.addEventListener("submit", async event => {
    event.preventDefault();
    if (busy || saved) return;
    if (!token) { status.textContent = "Please complete the verification first."; return; }
    if (!estimateForm.reportValidity()) return;
    submissionError = false;
    const formData = new FormData(estimateForm);
    const data = Object.fromEntries(fields.map(key => [key, String(formData.get(key) || "").trim()]));
    updateText(data);
    busy = true; sync();
    status.textContent = "Submitting your request…";
    try {
      const r = await fetch("/api/estimates/request", {
        method:"POST", headers:{"Content-Type":"application/json"},
        body:JSON.stringify({...data, token})
      });
      const result = await r.json();
      if (!r.ok || result.ok !== true) throw Error(result.error || "Unable to submit.");
      saved = true;
      for (const element of estimateForm.querySelectorAll("input,select,textarea")) element.disabled = true;
      textLink.textContent = "Text Rafael and add photos (optional)";
      textLink.hidden = false;
      textLink.style.display = "inline-flex";
      status.textContent = "Request submitted successfully.";
      confirmation.hidden = false;
      confirmation.focus();
      submit.textContent = "Request submitted";
    } catch (e) {
      submissionError = true;
      confirmation.hidden = true;
      textLink.hidden = true;
      textLink.style.display = "none";
      status.textContent = (e.message || "Unable to submit.") + " Please try again or call Rafael. Your request is not confirmed.";
      resetVerification();
    } finally { busy = false; sync(); }
  });
  estimateForm.addEventListener("invalid", () => {
    submissionError = true;
    status.textContent = "Please check the required fields above before submitting.";
  }, true);
  sync();
  init();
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


