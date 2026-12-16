// Open or close the "More" and "Account" menus. Opening one closes the other.
function toggleMenu(id) {
  const menu = document.getElementById(id);
  const open = menu.style.display !== "block";
  closeMenus();
  if (open) {
    menu.style.display = "block";
    menu.parentElement.querySelector("button").setAttribute("aria-expanded", "true");
  }
}
function closeMenus() {
  document.querySelectorAll("#dropdownOptions, #drop").forEach(menu => {
    menu.style.display = "none";
    menu.parentElement.querySelector("button").setAttribute("aria-expanded", "false");
  });
}
function toggleDropDown() { toggleMenu("dropdownOptions"); }
function accountButton() { toggleMenu("drop"); }

// Close the menus on a click outside, on a menu link, or with the Escape key.
document.addEventListener("click", event => {
  if (!event.target.closest(".dropdown, .account-menu") || event.target.closest(".dropdown-options a")) closeMenus();
});
document.addEventListener("keydown", event => {
  if (event.key === "Escape") closeMenus();
});

   // FAQ accordion: keep one answer open at a time.
  document.querySelectorAll(".faq-question").forEach(button => {
    button.addEventListener("click", () => {
      const item = button.closest(".faq-item");
      const wasOpen = item.classList.contains("open");
      document.querySelectorAll(".faq-item").forEach(other => {
        other.classList.remove("open");
        const otherButton = other.querySelector(".faq-question");
        otherButton.setAttribute("aria-expanded", "false");
        otherButton.querySelector("span").textContent = "+";
      });
      if (!wasOpen) {
        item.classList.add("open");
        button.setAttribute("aria-expanded", "true");
        button.querySelector("span").textContent = "−";
      }
    })
  });

// Dark / light theme: one icon button (sun = light, moon = dark).
const themeButton = document.getElementById("themeBtn");
function setTheme(dark) {
  document.body.classList.toggle("dark-theme", dark);
  if (themeButton) {
    themeButton.querySelector("i").className = "fa-solid " + (dark ? "fa-moon" : "fa-sun");
    themeButton.setAttribute("aria-label", dark ? "Switch to light mode" : "Switch to dark mode");
  }
  try { localStorage.setItem("theme", dark ? "dark" : "light"); } catch (e) {}
}
try { setTheme(localStorage.getItem("theme") === "dark"); } catch (e) {}
themeButton?.addEventListener("click", () =>
  setTheme(!document.body.classList.contains("dark-theme")));

const value = id => document.getElementById(id).value.trim();
const WHATSAPP = "https://wa.me/254720910760?text=";
function openWhatsApp(lines) {
  window.open(WHATSAPP + encodeURIComponent(lines.join("\n")), "_blank", "noopener");
}

// ---- Supabase connection ----
// The URL and publishable key are meant to be public. Row Level Security in
// the database is what protects the data. NEVER put the secret key here.
const SUPABASE_URL = "https://amckkdfvfcovpgbgcvjs.supabase.co";
const SUPABASE_KEY = "sb_publishable_OT_Vr1rmT8rGfFqqmqOjDw_SO7pbEt9";
const db = window.supabase ? window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY) : null;

// ---- Account menu: show the logged-in customer and a Log out link ----
async function updateAccountMenu() {
  const menu = document.getElementById("drop");
  if (!db || !menu) return;
  const { data } = await db.auth.getSession();
  const user = data.session?.user;
  if (!user) return; // not logged in: keep the Login / Register links

  menu.innerHTML = "";

  const who = document.createElement("a");
  who.href = "#";
  who.style.pointerEvents = "none"; // just a label, not clickable
  who.innerHTML = '<i class="fa-regular fa-circle-user"></i> ';
  who.append(user.email); // textContent-safe: never inserted as HTML
  menu.appendChild(who);

  const jobs = document.createElement("a");
  jobs.href = "my-requests.html";
  jobs.innerHTML = '<i class="fa-solid fa-print"></i> My print jobs';
  menu.appendChild(jobs);

  // Admins get an extra link to the admin page.
  const { data: profile } = await db.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (profile?.role === "admin" || profile?.role === "staff") {
    const admin = document.createElement("a");
    admin.href = "admin.html";
    admin.innerHTML = '<i class="fa-solid fa-user-shield"></i> ' + (profile.role === "admin" ? "Admin" : "Staff panel");
    menu.appendChild(admin);
  }

  const logout = document.createElement("a");
  logout.href = "#";
  logout.innerHTML = '<i class="fa-solid fa-right-from-bracket"></i> Log out';
  logout.addEventListener("click", async event => {
    event.preventDefault();
    await db.auth.signOut();
    window.location.href = "index.html";
  });
  menu.appendChild(logout);
}
updateAccountMenu();

// Printing request form -> saved in Supabase (print_requests table), then WhatsApp.
// If saving fails, WhatsApp still opens so the customer is never blocked.
function showPrintMessage(text, ok, linkUrl) {
  const box = document.getElementById("printMsg");
  if (!box) return;
  box.className = "form-msg " + (ok ? "ok" : "error");
  box.textContent = text;
  if (linkUrl) {
    const link = document.createElement("a");
    link.href = linkUrl;
    link.target = "_blank";
    link.rel = "noopener";
    link.textContent = "Open WhatsApp";
    box.append(" ", link);
  }
}

document.getElementById("printingForm")?.addEventListener("submit", async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector("button[type=submit]");

  const request = {
    customer_name: value("customerName"),
    document_name: value("documentName"),
    copies: parseInt(value("copies"), 10) || 1,
    paper_size: value("paperSize"),
    print_type: value("printType"),
    print_side: value("printSide"),
    instructions: value("instructions") || null
  };
  const waUrl = WHATSAPP + encodeURIComponent([
    "PRINTING REQUEST",
    "Name: " + request.customer_name,
    "Document: " + request.document_name,
    "Copies: " + request.copies,
    "Paper size: " + request.paper_size,
    "Type: " + request.print_type,
    "Sides: " + request.print_side,
    "Instructions: " + (request.instructions || "None")
  ].join("\n"));

  button.disabled = true;
  showPrintMessage("Saving your request...", true);

  let saved = false;
  if (db) {
    // If the customer is logged in, link the request to their account so they can track it.
    const { data } = await db.auth.getSession();
    const { error } = await db.from("print_requests").insert({
      ...request,
      user_id: data.session?.user.id ?? null
    });
    if (error) console.error("Print request error:", error);
    saved = !error;
  }
  button.disabled = false;

  // Open WhatsApp so the customer can attach the document.
  const popup = window.open(waUrl, "_blank");
  if (popup) popup.opener = null;

  if (saved) {
    form.reset();
    showPrintMessage("Request saved! Now attach your document in WhatsApp. If it did not open:", true, waUrl);
  } else {
    showPrintMessage("We could not save your request online, but you can still send it on WhatsApp:", false, waUrl);
  }
});

// "Send us a message" button -> saved in Supabase (contact_messages table)
document.getElementById("sendMessage")?.addEventListener("click", async event => {
  const button = event.currentTarget;
  const name = value("contactName"), reply = value("contactReply"),
        subject = value("contactSubject"), message = value("contactMessage");

  if (!name || !reply || !message)
    return showMessage("contactMsg", "Please fill in your name, email or mobile, and your message.", false);
  if (!db)
    return showMessage("contactMsg", "Could not connect right now. Please call or WhatsApp us instead.", false);

  button.disabled = true;
  showMessage("contactMsg", "Sending...", true);

  const { error } = await db.from("contact_messages").insert({
    full_name: name,
    contact: reply,
    subject: subject || null,
    message: message
  });

  button.disabled = false;
  if (error) {
    console.error("Contact form error:", error);
    return showMessage("contactMsg", "Sorry, your message could not be sent. Please try again or call us.", false);
  }
  ["contactName", "contactReply", "contactSubject", "contactMessage"]
    .forEach(id => { document.getElementById(id).value = ""; });
  showMessage("contactMsg", "Thank you! Your message has been sent. We'll get back to you soon.", true);
});

// Login and registration: these only CHECK what was typed.
// Real accounts need a server, so nothing is saved or sent.
function showMessage(id, text, ok) {
  const box = document.getElementById(id);
  box.textContent = text;
  box.className = "form-msg " + (ok ? "ok" : "error");
}
function onEnter(ids, buttonId) {
  ids.forEach(id => document.getElementById(id)?.addEventListener("keydown", event => {
    if (event.key === "Enter") document.getElementById(buttonId).click();
  }));
}

document.getElementById("loginBtn")?.addEventListener("click", () => {
  if (!value("loginUser") || !value("loginPass"))
    return showMessage("loginMsg", "Enter your username and password.", false);
  showMessage("loginMsg", "Details look complete. Online login is not available yet.", true);
});
onEnter(["loginUser", "loginPass"], "loginBtn");

document.getElementById("registerBtn")?.addEventListener("click", () => {
  const fail = text => showMessage("registerMsg", text, false);
  const password = document.getElementById("regPass").value;
  if (!value("firstName") || !value("lastName")) return fail("Enter your first and last name.");
  if (!/^\S+@\S+\.\S+$/.test(value("regEmail"))) return fail("Enter a valid email address.");
  if (!/^(\+254|0)\d{9}$/.test(value("regPhone").replace(/\s/g, ""))) return fail("Enter a valid phone number, e.g. 0712345678.");
  if (password.length < 8) return fail("Password must be at least 8 characters.");
  if (password !== document.getElementById("regConfirm").value) return fail("Passwords do not match.");
  if (!document.getElementById("terms").checked) return fail("Please agree to the Terms of Service and Privacy Policy.");
  showMessage("registerMsg", "Details look good. Online registration is not available yet.", true);
});
onEnter(["firstName", "lastName", "regEmail", "regPhone", "regPass", "regConfirm"], "registerBtn");


// Responsive mobile navigation.
const mobileMenuButton = document.querySelector(".mobile-menu-toggle");
const siteNavigation = document.getElementById("site-navigation");

mobileMenuButton?.addEventListener("click", () => {
  const isOpen = siteNavigation?.classList.toggle("is-open") ?? false;
  mobileMenuButton.setAttribute("aria-expanded", String(isOpen));
  mobileMenuButton.setAttribute(
    "aria-label",
    isOpen ? "Close navigation menu" : "Open navigation menu"
  );
  const icon = mobileMenuButton.querySelector("i");
  if (icon) {
    icon.classList.toggle("fa-bars", !isOpen);
    icon.classList.toggle("fa-xmark", isOpen);
  }
});
// Close the mobile panel after choosing a section or page.
siteNavigation?.querySelectorAll("a").forEach(link => {
  link.addEventListener("click", () => {
    siteNavigation.classList.remove("is-open");
    mobileMenuButton?.setAttribute("aria-expanded", "false");
    mobileMenuButton?.setAttribute("aria-label", "Open navigation menu");
    const icon = mobileMenuButton?.querySelector("i");
    icon?.classList.add("fa-bars");
    icon?.classList.remove("fa-xmark");
  });
});

// Smooth pop-up on scroll for everything with class="reveal".
if ("IntersectionObserver" in window) {
  document.documentElement.classList.add("reveal-ready");
  const observer = new IntersectionObserver(entries => {
    let order = 0; // items appearing together follow one another
    entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      const element = entry.target;
      const delay = Math.min(order++, 4) * 100;
      element.style.transitionDelay = delay + "ms";
      element.classList.add("active");
      observer.unobserve(element);
      // Afterwards remove the classes so hover effects work normally again.
      setTimeout(() => {
        element.classList.remove("reveal", "active");
        element.style.transitionDelay = "";
      }, delay + 900);
    });
  }, { rootMargin: "0px 0px -40px 0px" });
  document.querySelectorAll(".reveal").forEach(element => observer.observe(element));
}
