import { initializeApp } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";
import {
  getAuth, onAuthStateChanged, createUserWithEmailAndPassword,
  signInWithEmailAndPassword, sendPasswordResetEmail, signOut
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";

const config = window.AGRIGROW_FIREBASE_CONFIG || {};
const status = document.getElementById("agrigrowAuthStatus");
const authForm = document.getElementById("agrigrowAuthForm");
const emailInput = document.getElementById("agrigrowEmail");
const passwordInput = document.getElementById("agrigrowPassword");
const signOutButton = document.getElementById("agrigrowSignOut");
const resetPasswordButton = document.getElementById("agrigrowResetPassword");
const authActions = document.getElementById("agrigrowAuthActions");
const collaboration = document.getElementById("agrigrowCollaboration");
const accountDashboard = document.getElementById("agrigrowAccountDashboard");
const loginPrompt = document.getElementById("agrigrowLoginPrompt");
const poolForm = document.getElementById("agrigrowPoolForm");
const poolList = document.getElementById("agrigrowPoolList");
const messagePanel = document.getElementById("agrigrowMessagePanel");
const messageList = document.getElementById("agrigrowMessages");
const messageForm = document.getElementById("agrigrowMessageForm");
const profileForm = document.getElementById("agrigrowProfileForm");
const saleForm = document.getElementById("agrigrowSaleForm");
const profileStatus = document.getElementById("agrigrowProfileStatus");
const reportSummary = document.getElementById("agrigrowReportSummary");
const salesList = document.getElementById("agrigrowSalesList");
let auth = null;
let activePoolId = null;
let authMode = "signin";
let messageTimer = null;

function setStatus(message) { if (status) status.textContent = message; }
function configured() {
  return config.apiKey && !config.apiKey.startsWith("REPLACE_") &&
    config.projectId && !config.projectId.startsWith("REPLACE_") &&
    config.appId && !config.appId.startsWith("REPLACE_");
}
function make(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}
async function api(path, options = {}) {
  const user = auth.currentUser;
  if (!user) throw new Error("Please sign in first.");
  const token = await user.getIdToken();
  const response = await fetch(path, {
    ...options,
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + token, ...(options.headers || {}) }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Request failed");
  return data;
}
async function loadProfile() {
  const data = await api("/api/farmers/me");
  const p = data.profile || {};
  document.getElementById("agrigrowDisplayName").value = p.displayName || auth.currentUser.displayName || "";
  document.getElementById("agrigrowDistrict").value = p.district || "";
  document.getElementById("agrigrowVillage").value = p.village || "";
  document.getElementById("agrigrowLanguage").value = p.preferredLanguage || "mr";
}
function renderReport(data) {
  const summary = data.summary || {};
  reportSummary.replaceChildren();
  [
    ["Sales recorded", summary.salesCount || 0],
    ["Quantity sold", Number(summary.totalQuantityQtl || 0).toFixed(2) + " qtl"],
    ["Gross sale value", "₹" + Number(summary.grossValue || 0).toLocaleString("en-IN")],
    ["Transport cost", "₹" + Number(summary.transportCost || 0).toLocaleString("en-IN")],
    ["Net after transport", "₹" + Number(summary.netValue || 0).toLocaleString("en-IN")]
  ].forEach(([label, value]) => {
    const card = make("div", "report-stat");
    card.append(make("span", "", label), make("strong", "", String(value)));
    reportSummary.append(card);
  });
  salesList.replaceChildren();
  if (!data.sales || !data.sales.length) {
    salesList.append(make("p", "", "No sales recorded yet. Add your first sale above to start tracking your progress."));
    return;
  }
  data.sales.forEach(sale => {
    const row = make("article", "sale-row");
    row.append(
      make("strong", "", sale.crop + " · " + sale.soldOn),
      make("p", "", Number(sale.quantityQtl).toFixed(2) + " qtl × ₹" + Number(sale.pricePerQtl).toLocaleString("en-IN") + " = ₹" + Number(sale.grossValue).toLocaleString("en-IN")),
      make("p", "", "Transport: ₹" + Number(sale.transportCost).toLocaleString("en-IN") + " · Net: ₹" + Number(sale.netValue).toLocaleString("en-IN"))
    );
    salesList.append(row);
  });
}
async function loadReport() { renderReport(await api("/api/farmers/report")); }
function showSignedIn(user) {
  authActions.hidden = Boolean(user);
  signOutButton.hidden = !user;
  collaboration.hidden = !user;
  accountDashboard.hidden = !user;
  if (loginPrompt) loginPrompt.hidden = Boolean(user);
  if (resetPasswordButton) resetPasswordButton.hidden = Boolean(user);
  setStatus(user ? "Signed in as " + (user.email || "farmer") : "Sign in or create a farmer account to access your dashboard and truck pools.");
  if (user) {
    if (document.querySelector("#loginSection.page-view.active") && typeof window.showPage === "function") window.showPage("accountSection");
    Promise.all([loadProfile(), loadReport(), loadPools()]).catch(err => setStatus(err.message));
  } else {
    poolList.replaceChildren();
    messagePanel.hidden = true;
    activePoolId = null;
    if (messageTimer) clearInterval(messageTimer);
    profileForm.reset(); saleForm.reset(); reportSummary.replaceChildren(); salesList.replaceChildren();
  }
}
async function loadPools() {
  const data = await api("/api/pools");
  poolList.replaceChildren();
  if (!data.pools.length) {
    poolList.append(make("p", "", "No open truck pools yet. Create the first one."));
    return;
  }
  data.pools.forEach(pool => {
    const card = make("article", "info-box");
    const heading = make("h3", "", pool.crop + " · " + pool.mandi);
    const detail = make("p", "", pool.district + " · " + pool.quantityQtl + " quintals · " + (pool.memberCount || 1) + "/4 farmers" + (pool.departureDate ? " · " + pool.departureDate : ""));
    const join = make("button", "btn", "Join / Open chat");
    join.type = "button";
    join.addEventListener("click", async () => {
      try {
        await api("/api/pools/" + encodeURIComponent(pool.id), { method: "POST", body: "{}" });
        activePoolId = pool.id;
        messagePanel.hidden = false;
        await loadMessages();
        if (messageTimer) clearInterval(messageTimer);
        messageTimer = setInterval(() => loadMessages().catch(() => {}), 5000);
        setStatus("Joined pool for " + pool.crop + ". Messages refresh every 5 seconds.");
        loadPools().catch(() => {});
      } catch (err) { setStatus(err.message); }
    });
    card.append(heading, detail, join);
    poolList.append(card);
  });
}
async function loadMessages() {
  if (!activePoolId) return;
  const data = await api("/api/pools/" + encodeURIComponent(activePoolId) + "/messages");
  messageList.replaceChildren();
  data.messages.forEach(message => {
    const item = make("div", "chat-msg", "");
    item.append(make("div", "chat-sender", message.senderName || "Farmer"));
    item.append(make("div", "", message.text || ""));
    messageList.append(item);
  });
  messageList.scrollTop = messageList.scrollHeight;
}
if (!configured()) {
  setStatus("Firebase setup required: add your Firebase Web App config to firebase-config.js, then enable Email/Password Authentication and Firestore.");
  authActions.hidden = true;
} else {
  try {
    const app = initializeApp(config);
    auth = getAuth(app);
    onAuthStateChanged(auth, showSignedIn);
    document.getElementById("agrigrowSignIn").addEventListener("click", () => { authMode = "signin"; });
    document.getElementById("agrigrowSignUp").addEventListener("click", () => { authMode = "signup"; });
    authForm.addEventListener("submit", async event => {
      event.preventDefault();
      authMode = event.submitter?.dataset.authMode || authMode;
      const buttons = authForm.querySelectorAll("button");
      buttons.forEach(button => { button.disabled = true; });
      try {
        if (authMode === "signup") await createUserWithEmailAndPassword(auth, emailInput.value.trim(), passwordInput.value);
        else await signInWithEmailAndPassword(auth, emailInput.value.trim(), passwordInput.value);
        authForm.reset();
      } catch (err) { setStatus(err.message); }
      finally { buttons.forEach(button => { button.disabled = false; }); }
    });
    resetPasswordButton.addEventListener("click", async () => {
      const email = emailInput.value.trim();
      if (!email) { setStatus("Enter your email address first, then tap Forgot password."); emailInput.focus(); return; }
      try { await sendPasswordResetEmail(auth, email); setStatus("Password reset email sent. Check your inbox."); }
      catch (err) { setStatus(err.message); }
    });
    signOutButton.addEventListener("click", () => signOut(auth));
    profileForm.addEventListener("submit", async event => {
      event.preventDefault();
      try {
        await api("/api/farmers/me", { method: "PUT", body: JSON.stringify(Object.fromEntries(new FormData(profileForm).entries())) });
        profileStatus.textContent = "Your farmer profile has been saved securely.";
      } catch (err) { profileStatus.textContent = err.message; }
    });
    saleForm.addEventListener("submit", async event => {
      event.preventDefault();
      const form = new FormData(saleForm);
      try {
        await api("/api/farmers/report", { method: "POST", body: JSON.stringify({
          crop: form.get("crop"), quantityQtl: Number(form.get("quantityQtl")),
          pricePerQtl: Number(form.get("pricePerQtl")), transportCost: Number(form.get("transportCost") || 0),
          soldOn: form.get("soldOn")
        })});
        saleForm.reset();
        await loadReport();
        setStatus("Sale added to your farmer report.");
      } catch (err) { setStatus(err.message); }
    });
    poolForm.addEventListener("submit", async event => {
      event.preventDefault();
      const form = new FormData(poolForm);
      try {
        await api("/api/pools", { method: "POST", body: JSON.stringify({
          crop: form.get("crop"), quantityQtl: Number(form.get("quantityQtl")),
          district: form.get("district"), mandi: form.get("mandi"), departureDate: form.get("departureDate")
        })});
        poolForm.reset();
        setStatus("Truck pool created. Other signed-in farmers can now join.");
        await loadPools();
      } catch (err) { setStatus(err.message); }
    });
    messageForm.addEventListener("submit", async event => {
      event.preventDefault();
      const input = document.getElementById("agrigrowMessageInput");
      const text = input.value.trim();
      if (!text || !activePoolId) return;
      try {
        await api("/api/pools/" + encodeURIComponent(activePoolId) + "/messages", { method: "POST", body: JSON.stringify({ text }) });
        input.value = "";
        await loadMessages();
      } catch (err) { setStatus(err.message); }
    });
  } catch (err) {
    setStatus("Firebase could not initialize. Check firebase-config.js: " + err.message);
  }
}
