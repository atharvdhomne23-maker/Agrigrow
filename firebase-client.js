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
const roleChoice = document.getElementById("agrigrowRoleChoice");
const roleModeSelect = document.getElementById("roleModeSelect");
const listingForm = document.getElementById("agrigrowListingForm");
let currentRole = null;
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
function applyRoleUi(role) {
  currentRole = role;
  window.AGRIGROW_ROLE = role;
  if (roleModeSelect) { roleModeSelect.hidden = !role; roleModeSelect.value = role || "farmer"; }
  const roleSetupControls = document.getElementById("roleSetupControls");
  if (roleSetupControls) roleSetupControls.hidden = Boolean(role);
  document.querySelectorAll("[data-buyer-only]").forEach(el => { el.hidden = role !== "buyer"; });
  const farmerOnly = ["navChat"];
  farmerOnly.forEach(id => { const el = document.getElementById(id); if (el) el.hidden = role === "buyer"; });
  const loginTitle = document.getElementById("loginTitle");
  const loginIntro = document.querySelector(".login-intro");
  if (loginTitle) loginTitle.textContent = role === "buyer" ? "Welcome back, Buyer!" : "Welcome back, Farmer!";
  if (loginIntro) loginIntro.textContent = role === "buyer"
    ? "Find farm produce, request the quantity you need and track your purchase requests."
    : "Sign in to track your harvest, check your progress and make smarter selling decisions.";
}
async function saveRole(role) {
  const data = await api("/api/account/role", { method: "PUT", body: JSON.stringify({ role }) });
  applyRoleUi(data.role);
  if (data.role === "buyer") {
    collaboration.hidden = true;
    accountDashboard.hidden = true;
    if (loginPrompt) loginPrompt.hidden = true;
    if (resetPasswordButton) resetPasswordButton.hidden = true;
    await loadMarketplace();
    if (typeof window.showPage === "function") window.showPage("buyerSection");
  } else if (data.role === "farmer") {
    collaboration.hidden = false;
    accountDashboard.hidden = false;
    if (loginPrompt) loginPrompt.hidden = true;
    if (resetPasswordButton) resetPasswordButton.hidden = true;
    await Promise.all([loadProfile(), loadReport(), loadPools(), loadOrders()]);
    if (typeof window.showPage === "function") window.showPage("accountSection");
  }
  setStatus("You are now using AGRIGROW as a " + data.role + ".");
}
async function loadRole() {
  const data = await api("/api/account/role");
  return data.role || null;
}
async function showSignedIn(user) {
  authActions.hidden = Boolean(user);
  signOutButton.hidden = !user;
  const headerSignOut = document.getElementById("agrigrowHeaderSignOut");
  if (headerSignOut) headerSignOut.hidden = !user;
  if (!user) {
    applyRoleUi(null);
    collaboration.hidden = true;
    accountDashboard.hidden = true;
    if (loginPrompt) loginPrompt.hidden = false;
    setStatus("Sign in or create an AGRIGROW account.");
    poolList.replaceChildren();
    messagePanel.hidden = true;
    activePoolId = null;
    if (messageTimer) clearInterval(messageTimer);
    profileForm.reset(); saleForm.reset(); reportSummary.replaceChildren(); salesList.replaceChildren();
    return;
  }
  try {
    let role = await loadRole();
    if (!role) {
      setStatus("Choose Farmer or Buyer above to set up this account mode.");
      role = roleChoice?.value || "farmer";
      await saveRole(role);
      return;
    }
    applyRoleUi(role);
    if (role === "farmer") {
      collaboration.hidden = false;
      accountDashboard.hidden = false;
      if (loginPrompt) loginPrompt.hidden = true;
      if (resetPasswordButton) resetPasswordButton.hidden = true;
      await Promise.all([loadProfile(), loadReport(), loadPools(), loadOrders()]);
      if (document.querySelector("#loginSection.page-view.active") && typeof window.showPage === "function") window.showPage("accountSection");
    } else {
      collaboration.hidden = true;
      accountDashboard.hidden = true;
      if (loginPrompt) loginPrompt.hidden = true;
      if (resetPasswordButton) resetPasswordButton.hidden = true;
      await loadMarketplace();
      await loadOrders();
      if (typeof window.showPage === "function") window.showPage("buyerSection");
    }
    setStatus("Signed in as " + (user.email || role) + " · " + role + " account");
  } catch (err) { setStatus(err.message); }
}
let buyerCart = [];
let marketplaceListings = [];
let activeBuyerCropFilter = "";
const checkoutDialog = document.getElementById("buyerCheckoutDialog");
const checkoutForm = document.getElementById("buyerCheckoutForm");
function renderBuyerCart() {
  const target = document.getElementById("buyerCartItems");
  const totalEl = document.getElementById("buyerCartTotal");
  const countEl = document.getElementById("buyerCartCount");
  const checkoutButton = document.getElementById("buyerCheckoutButton");
  if (!target || !totalEl || !countEl || !checkoutButton) return;
  target.replaceChildren();
  const total = buyerCart.reduce((sum, row) => sum + row.quantityQtl * row.pricePerQtl, 0);
  const count = buyerCart.reduce((sum, row) => sum + row.quantityQtl, 0);
  countEl.textContent = buyerCart.length + (buyerCart.length === 1 ? " item" : " items");
  const overviewCart = document.getElementById("buyerCartOverview");
  if (overviewCart) overviewCart.textContent = buyerCart.length.toLocaleString("en-IN");
  totalEl.textContent = "₹" + total.toLocaleString("en-IN", { maximumFractionDigits: 2 });
  checkoutButton.disabled = buyerCart.length === 0;
  if (!buyerCart.length) { target.append(make("p", "", "Your cart is empty. Add produce from a farmer's listing.")); return; }
  buyerCart.forEach(row => {
    const line = make("article", "buyer-cart-row");
    const detail = make("div");
    detail.append(make("strong", "", row.crop + (row.isDemo ? " · DEMO" : "")), make("small", "", row.quantityQtl + " quintals × ₹" + row.pricePerQtl.toLocaleString("en-IN") + " / qtl"));
    const controls = make("div");
    controls.append(make("strong", "", "₹" + (row.quantityQtl * row.pricePerQtl).toLocaleString("en-IN", {maximumFractionDigits:2})));
    const remove = make("button", "", "Remove");
    remove.type = "button";
    remove.addEventListener("click", () => { buyerCart = buyerCart.filter(item => item.listingId !== row.listingId); renderBuyerCart(); });
    controls.append(remove);
    line.append(detail, controls);
    target.append(line);
  });
}
function addListingToCart(item, quantity) {
  const existing = buyerCart.find(row => row.listingId === item.id);
  const alreadyAdded = existing ? existing.quantityQtl : 0;
  if (!Number.isFinite(quantity) || quantity <= 0 || quantity + alreadyAdded > Number(item.remainingQtl || 0)) {
    throw new Error("Enter a valid quantity within the available amount.");
  }
  if (existing) existing.quantityQtl = Math.round((existing.quantityQtl + quantity) * 100) / 100;
  else buyerCart.push({listingId:item.id,crop:item.crop,quantityQtl:quantity,pricePerQtl:Number(item.pricePerQtl),remainingQtl:Number(item.remainingQtl),district:item.district,village:item.village || "",isDemo:Boolean(item.isDemo)});
  renderBuyerCart();
}
async function loadMarketplace() {
  const target = document.getElementById("buyerListings");
  const statusEl = document.getElementById("buyerListingStatus");
  if (!target) return;
  target.replaceChildren();
  statusEl.textContent = "Loading farmer produce listings…";
  try {
    const data = await api("/api/marketplace/listings");
    marketplaceListings = data.listings || [];
    const availableCount = document.getElementById("buyerAvailableCount");
    if (availableCount) availableCount.textContent = marketplaceListings.length.toLocaleString("en-IN");
    const visibleListings = activeBuyerCropFilter
      ? marketplaceListings.filter(item => String(item.crop || "").toLowerCase().includes(activeBuyerCropFilter.toLowerCase()))
      : marketplaceListings;
    if (!visibleListings.length && marketplaceListings.length === 0) {
      const demoListings = [
        { crop:"Onion", district:"Nashik", village:"Lasalgaon", sellerName:"Demo Farmer — Ramesh", remainingQtl:18, pricePerQtl:1450 },
        { crop:"Tomato", district:"Pune", village:"Junnar", sellerName:"Demo Farmer — Suresh", remainingQtl:8, pricePerQtl:1200 },
        { crop:"Soybean", district:"Pune", village:"Baramati", sellerName:"Demo Farmer — Sunita", remainingQtl:25, pricePerQtl:4650 },
        { crop:"Wheat", district:"Ahmednagar", village:"Rahuri", sellerName:"Demo Farmer — Mahesh", remainingQtl:30, pricePerQtl:2550 },
        { crop:"Potato", district:"Satara", village:"Koregaon", sellerName:"Demo Farmer — Anita", remainingQtl:12, pricePerQtl:1800 },
        { crop:"Green Chilli", district:"Kolhapur", village:"Kagal", sellerName:"Demo Farmer — Vijay", remainingQtl:5, pricePerQtl:3200 }
      ];
      const filteredDemo = activeBuyerCropFilter
        ? demoListings.filter(item => item.crop.toLowerCase().includes(activeBuyerCropFilter.toLowerCase()))
        : demoListings;
      if (availableCount) availableCount.textContent = filteredDemo.length.toLocaleString("en-IN") + " demo";
      statusEl.textContent = "Showing " + filteredDemo.length + " sample farmer listings for demonstration only. No live offers are available yet.";
      if (activeBuyerCropFilter && !filteredDemo.length) {
        statusEl.textContent = "No sample listing found for " + activeBuyerCropFilter + ".";
      }
      filteredDemo.forEach((item, index) => {
        item.id = "demo-" + item.crop.toLowerCase().replace(/[^a-z0-9]+/g, "-");
        item.isDemo = true;
        const card = make("article", "buyer-listing-card");
        card.append(make("span", "buyer-order-status", "DEMO LISTING"));
        card.append(make("h4", "", item.crop));
        card.append(make("p", "", item.village + ", " + item.district));
        card.append(make("p", "", "Seller: " + item.sellerName));
        card.append(make("p", "", "Sample quantity: " + item.remainingQtl.toLocaleString("en-IN") + " quintals"));
        card.append(make("strong", "", "Sample price: ₹" + item.pricePerQtl.toLocaleString("en-IN") + " / quintal"));
        card.append(make("p", "", "Illustrative data only — not a live farmer offer."));
        const qty = document.createElement("input");
        qty.type = "number"; qty.min = "0.01"; qty.max = String(item.remainingQtl); qty.step = "0.01"; qty.placeholder = "Quantity in quintals"; qty.setAttribute("aria-label", "Demo quantity to add in quintals");
        const preview = make("button", "btn btn-outline", "Add sample to cart");
        preview.type = "button";
        preview.addEventListener("click", () => {
          try {
            addListingToCart(item, Number(qty.value));
            statusEl.textContent = item.crop + " sample added to your demo cart. No farmer has been contacted.";
            qty.value = "";
          } catch (err) { statusEl.textContent = err.message; }
        });
        card.append(qty, preview);
        target.append(card);
      });
      return;
    }
    if (!visibleListings.length) {
      statusEl.textContent = activeBuyerCropFilter
        ? "No farmer listing found for " + activeBuyerCropFilter + " yet. Browse all available produce below."
        : "No farmer listings yet. Please check again soon.";
      if (activeBuyerCropFilter) {
        const clear = make("button", "btn btn-outline", "Show all produce");
        clear.type = "button";
        clear.addEventListener("click", () => { activeBuyerCropFilter = ""; loadMarketplace(); });
        target.append(clear);
      }
      return;
    }
    statusEl.textContent = visibleListings.length + " produce listings available." + (activeBuyerCropFilter ? " Filtered by " + activeBuyerCropFilter + "." : "");
    if (activeBuyerCropFilter) {
      const clear = make("button", "btn btn-outline", "Show all produce");
      clear.type = "button";
      clear.addEventListener("click", () => { activeBuyerCropFilter = ""; loadMarketplace(); });
      target.append(clear);
    }
    visibleListings.forEach(item => {
      const card = make("article", "buyer-listing-card");
      card.append(make("h4", "", item.crop));
      card.append(make("p", "", (item.village ? item.village + ", " : "") + item.district));
      card.append(make("p", "", "Seller: " + (item.sellerName || "AGRIGROW farmer")));
      card.append(make("p", "", "Available: " + Number(item.remainingQtl || 0).toLocaleString("en-IN") + " quintals"));
      card.append(make("strong", "", "₹" + Number(item.pricePerQtl).toLocaleString("en-IN") + " / quintal"));
      const qty = document.createElement("input");
      qty.type = "number"; qty.min = "0.01"; qty.max = String(item.remainingQtl || 0); qty.step = "0.01"; qty.placeholder = "Quantity in quintals"; qty.setAttribute("aria-label","Quantity to buy in quintals");
      const button = make("button", "btn", "Add to cart");
      button.type = "button";
      button.addEventListener("click", () => {
        try {
          addListingToCart(item, Number(qty.value));
          statusEl.textContent = item.crop + " added to your cart.";
          qty.value = "";
        } catch (err) { statusEl.textContent = err.message; }
      });
      card.append(qty, button);
      target.append(card);
    });
  } catch (err) { statusEl.textContent = err.message; }
}
function openBuyerCheckout() {
  if (!buyerCart.length) return;
  const summary = document.getElementById("buyerCheckoutSummary");
  const total = buyerCart.reduce((sum,row)=>sum+row.quantityQtl*row.pricePerQtl,0);
  summary.replaceChildren();
  buyerCart.forEach(row => summary.append(make("p","",row.crop+" · "+row.quantityQtl+" qtl · ₹"+(row.quantityQtl*row.pricePerQtl).toLocaleString("en-IN",{maximumFractionDigits:2}))));
  summary.append(make("strong","","Estimated total: ₹"+total.toLocaleString("en-IN",{maximumFractionDigits:2})));
  document.getElementById("buyerCheckoutStatus").textContent = "";
  const checkoutButton = document.getElementById("buyerPlaceOrderButton");
  if (checkoutButton) checkoutButton.textContent = buyerCart.every(row => row.isDemo) ? "Preview demo checkout" : "Place order request";
  checkoutDialog.showModal();
}
async function submitBuyerCheckout(event) {
  event.preventDefault();
  const button = document.getElementById("buyerPlaceOrderButton");
  const statusEl = document.getElementById("buyerCheckoutStatus");
  if (!buyerCart.length) return;
  const form = new FormData(checkoutForm);
  const common = {
    buyerName:String(form.get("buyerName")||"").trim(),
    buyerPhone:String(form.get("buyerPhone")||"").trim(),
    deliveryAddress:String(form.get("deliveryAddress")||"").trim(),
    deliveryNotes:String(form.get("deliveryNotes")||"").trim(),
    paymentMethod:String(form.get("paymentMethod")||"pay_on_delivery")
  };
  button.disabled = true;
  const isDemoCheckout = buyerCart.every(row => row.isDemo);
  if (isDemoCheckout) {
    statusEl.textContent = "Completing demo preview…";
    const listingStatus = document.getElementById("buyerListingStatus");
    const demoTotal = buyerCart.reduce((sum, row) => sum + row.quantityQtl * row.pricePerQtl, 0);
    buyerCart = [];
    renderBuyerCart();
    checkoutForm.reset();
    checkoutDialog.close();
    listingStatus.textContent = "Demo checkout preview complete (₹" + demoTotal.toLocaleString("en-IN", {maximumFractionDigits:2}) + "). This was a simulation only: no order was sent, no stock changed and no payment was collected.";
    button.disabled = false;
    return;
  }
  statusEl.textContent = "Sending your order request…";
  let placed = 0;
  try {
    for (const row of [...buyerCart]) {
      await api("/api/marketplace/orders", {
        method:"POST",
        body:JSON.stringify({listingId:row.listingId,quantityQtl:row.quantityQtl,...common})
      });
      placed++;
    }
    buyerCart = [];
    renderBuyerCart();
    checkoutForm.reset();
    statusEl.textContent = "Your order request has been sent.";
    checkoutDialog.close();
    const listingStatus = document.getElementById("buyerListingStatus");
    listingStatus.textContent = placed + " order request(s) sent. The farmer will confirm availability and payment directly.";
    await Promise.all([loadMarketplace(),loadOrders()]);
  } catch (err) {
    statusEl.textContent = placed
      ? placed + " item(s) were ordered, but another item failed: " + err.message + " Please check My purchase requests before retrying."
      : err.message;
    if (placed) { buyerCart = buyerCart.slice(placed); renderBuyerCart(); await loadOrders(); }
  } finally { button.disabled = false; }
}
async function loadOrders() {
  const target = currentRole === "buyer" ? document.getElementById("buyerOrders") : document.getElementById("farmerBuyerOrders");
  if (!target) return;
  target.replaceChildren();
  try {
    const data = await api("/api/marketplace/orders");
    if (currentRole === "buyer") {
      const orderCount = document.getElementById("buyerOrderOverview");
      if (orderCount) orderCount.textContent = data.orders.length.toLocaleString("en-IN");
    }
    if (!data.orders.length) { target.append(make("p", "", "No purchase requests yet.")); return; }
    data.orders.forEach(order => {
      const card = make("article", "buyer-order-card");
      const statusLabels = { requested: "Awaiting farmer", accepted: "Accepted", rejected: "Declined", fulfilled: "Fulfilled" };
      const heading = make("h4", "", order.crop);
      card.append(heading, make("span", "buyer-order-status", statusLabels[order.status] || order.status));
      card.append(make("p", "", Number(order.quantityQtl).toLocaleString("en-IN") + " quintals × ₹" + Number(order.pricePerQtl).toLocaleString("en-IN") + " = ₹" + Number(order.totalAmount).toLocaleString("en-IN")));
      if (currentRole === "buyer") card.append(make("p", "", "Farmer: " + (order.sellerName || "AGRIGROW farmer")));
      card.append(make("p", "", "Location: " + order.district + (order.village ? ", " + order.village : "")));
      const paymentLabels = {upi_direct:"UPI directly to farmer",pay_on_delivery:"Cash on delivery",bank_transfer:"Bank transfer"};
      card.append(make("p", "", "Payment: " + (paymentLabels[order.paymentMethod] || "Arrange with farmer") + " · " + (order.paymentStatus || "pending")));
      if (currentRole === "farmer") {
        card.append(make("p", "", "Buyer: " + (order.buyerName || "Buyer") + " · " + (order.buyerPhone || "No phone provided")));
        if (order.deliveryAddress) card.append(make("p", "", "Delivery: " + order.deliveryAddress));
        if (order.deliveryNotes) card.append(make("p", "", "Notes: " + order.deliveryNotes));
        const actions = make("div", "order-actions");
        const addStatusAction = (label, status) => {
          const button = make("button", "btn", label);
          button.type = "button";
          button.addEventListener("click", async () => {
            button.disabled = true;
            try {
              await api("/api/marketplace/orders", {
                method: "PUT",
                body: JSON.stringify({ orderId: order.id, status })
              });
              await loadOrders();
            } catch (err) {
              button.disabled = false;
              setStatus(err.message);
            }
          });
          actions.append(button);
        };
        if (order.status === "requested") {
          addStatusAction("Accept request", "accepted");
          addStatusAction("Reject request", "rejected");
        } else if (order.status === "accepted") {
          addStatusAction("Mark fulfilled", "fulfilled");
        }
        if (actions.childNodes.length) card.append(actions);
      }
      target.append(card);
    });
  } catch (err) { target.append(make("p", "", err.message)); }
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
    roleModeSelect?.addEventListener("change", async () => {
      const requestedRole = roleModeSelect.value;
      if (!auth.currentUser) {
        if (roleChoice) roleChoice.value = requestedRole;
        setStatus("Sign in or create an account to open the " + requestedRole + " workspace.");
        if (typeof window.showPage === "function") window.showPage("loginSection");
        return;
      }
      roleModeSelect.disabled = true;
      setStatus("Switching to your " + requestedRole + " workspace…");
      try {
        await saveRole(requestedRole);
      } catch (err) {
        setStatus("Could not switch workspace: " + err.message);
        roleModeSelect.value = currentRole || "farmer";
      } finally {
        roleModeSelect.disabled = false;
      }
    });
    document.getElementById("buyerSearchInput")?.addEventListener("change", event => {
      activeBuyerCropFilter = String(event.target.value || "").trim();
      loadMarketplace();
    });
    document.getElementById("buyerSearchInput")?.addEventListener("keydown", event => {
      if (event.key === "Enter") {
        event.preventDefault();
        activeBuyerCropFilter = String(event.currentTarget.value || "").trim();
        loadMarketplace();
      }
    });
    document.getElementById("buyerClearSearch")?.addEventListener("click", () => {
      activeBuyerCropFilter = "";
      const search = document.getElementById("buyerSearchInput");
      if (search) search.value = "";
      loadMarketplace();
    });
    document.getElementById("buyerCheckoutButton")?.addEventListener("click", openBuyerCheckout);
    document.getElementById("buyerCheckoutClose")?.addEventListener("click", () => checkoutDialog.close());
    checkoutForm?.addEventListener("submit", submitBuyerCheckout);
    window.addEventListener("agrigrow:filter-marketplace", event => {
      const wanted = String(event.detail?.crop || "").toLowerCase();
      activeBuyerCropFilter = wanted;
      if (currentRole === "buyer") loadMarketplace();
    });
    document.getElementById("agrigrowSignIn").addEventListener("click", () => { authMode = "signin"; });
    document.getElementById("agrigrowSignUp").addEventListener("click", () => { authMode = "signup"; });
    authForm.addEventListener("submit", async event => {
      event.preventDefault();
      authMode = event.submitter?.dataset.authMode || authMode;
      const buttons = authForm.querySelectorAll("button");
      buttons.forEach(button => { button.disabled = true; });
      try {
        if (authMode === "signup") {
          await createUserWithEmailAndPassword(auth, emailInput.value.trim(), passwordInput.value);
          await saveRole(roleChoice?.value || "farmer");
        } else {
          await signInWithEmailAndPassword(auth, emailInput.value.trim(), passwordInput.value);
          const existingRole = await loadRole();
          if (!existingRole) await saveRole(roleChoice?.value || "farmer");
        }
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
    const headerSignOutButton = document.getElementById("agrigrowHeaderSignOut");
    if (headerSignOutButton) {
      headerSignOutButton.addEventListener("click", async () => {
        headerSignOutButton.disabled = true;
        try {
          await signOut(auth);
          if (typeof window.showPage === "function") window.showPage("loginSection");
        } catch (err) {
          setStatus("Could not sign out: " + err.message);
        } finally {
          headerSignOutButton.disabled = false;
        }
      });
    }
    signOutButton.addEventListener("click", async () => {
      await signOut(auth);
      if (typeof window.showPage === "function") window.showPage("loginSection");
    });
    profileForm.addEventListener("submit", async event => {
      event.preventDefault();
      try {
        await api("/api/farmers/me", { method: "PUT", body: JSON.stringify(Object.fromEntries(new FormData(profileForm).entries())) });
        profileStatus.textContent = "Your farmer profile has been saved securely.";
      } catch (err) { profileStatus.textContent = err.message; }
    });
    listingForm?.addEventListener("submit", async event => {
      event.preventDefault();
      const form = new FormData(listingForm);
      const statusEl = document.getElementById("agrigrowListingStatus");
      try {
        await api("/api/marketplace/listings", { method: "POST", body: JSON.stringify(Object.fromEntries(form.entries())) });
        listingForm.reset();
        statusEl.textContent = "Your produce is now listed for buyers.";
      } catch (err) { statusEl.textContent = err.message; }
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
