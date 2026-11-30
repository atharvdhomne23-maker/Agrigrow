const { getAdmin, requireUser, requireRole, sendError } = require("../_lib/firebase");

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  try {
    const user = await requireUser(req);
    const db = getAdmin().firestore();
    if (req.method === "GET") {
      const roleDoc = await db.collection("users").doc(user.uid).get();
      const role = roleDoc.exists ? roleDoc.data().role : null;
      if (role === "buyer") {
        const snap = await db.collection("buyerOrders").where("buyerUid", "==", user.uid).limit(100).get();
        return res.status(200).json({ orders: snap.docs.map(d => ({ id: d.id, ...d.data() })) });
      }
      if (role === "farmer") {
        const snap = await db.collection("buyerOrders").where("sellerUid", "==", user.uid).limit(100).get();
        return res.status(200).json({ orders: snap.docs.map(d => ({ id: d.id, ...d.data() })) });
      }
      return res.status(403).json({ error: "Choose a farmer or buyer account first." });
    }
    if (req.method === "PUT") {
      await requireRole(req, "farmer");
      const body = req.body || {};
      const orderId = String(body.orderId || "").trim();
      const nextStatus = String(body.status || "").trim();
      if (!orderId || !["accepted", "rejected", "fulfilled"].includes(nextStatus)) {
        return res.status(400).json({ error: "Provide a valid order ID and order status." });
      }
      const orderRef = db.collection("buyerOrders").doc(orderId);
      const updatedOrder = await db.runTransaction(async tx => {
        const snap = await tx.get(orderRef);
        if (!snap.exists) throw Object.assign(new Error("Purchase request not found."), { statusCode: 404 });
        const order = snap.data();
        if (order.sellerUid !== user.uid) {
          throw Object.assign(new Error("You can only update purchase requests for your own listings."), { statusCode: 403 });
        }
        const allowed = (order.status === "requested" && ["accepted", "rejected"].includes(nextStatus)) ||
          (order.status === "accepted" && nextStatus === "fulfilled");
        if (!allowed) {
          throw Object.assign(new Error("This order cannot move from " + order.status + " to " + nextStatus + "."), { statusCode: 409 });
        }
        let listingRef = null;
        let listingSnap = null;
        if (nextStatus === "rejected") {
          listingRef = db.collection("produceListings").doc(String(order.listingId || ""));
          listingSnap = await tx.get(listingRef);
        }
        if (nextStatus === "rejected" && listingSnap && listingSnap.exists) {
          const listing = listingSnap.data();
          const currentRemaining = Number(listing.remainingQtl);
          const rejectedQuantity = Number(order.quantityQtl);
          if (Number.isFinite(currentRemaining) && currentRemaining >= 0 &&
              Number.isFinite(rejectedQuantity) && rejectedQuantity > 0) {
            const restoredRemaining = Math.round((currentRemaining + rejectedQuantity) * 100) / 100;
            tx.update(listingRef, {
              remainingQtl: restoredRemaining,
              status: restoredRemaining > 0 ? "open" : "fulfilled",
              updatedAt: getAdmin().firestore.FieldValue.serverTimestamp()
            });
          }
        }
        tx.update(orderRef, {
          status: nextStatus,
          updatedAt: getAdmin().firestore.FieldValue.serverTimestamp()
        });
        return { id: snap.id, ...order, status: nextStatus };
      });
      return res.status(200).json({ order: updatedOrder, message: "Purchase request updated." });
    }
    if (req.method === "POST") {
      await requireRole(req, "buyer");
      const body = req.body || {};
      const listingId = String(body.listingId || "").trim();
      const quantityQtl = Number(body.quantityQtl);
      const paymentMethod = String(body.paymentMethod || "pay_on_delivery");
      const buyerName = String(body.buyerName || "").trim().slice(0, 100);
      const buyerPhone = String(body.buyerPhone || "").trim().slice(0, 20);
      const deliveryAddress = String(body.deliveryAddress || "").trim().slice(0, 500);
      const deliveryNotes = String(body.deliveryNotes || "").trim().slice(0, 300);
      const allowedPayments = ["upi_direct", "pay_on_delivery", "bank_transfer"];
      if (!listingId || !Number.isFinite(quantityQtl) || quantityQtl <= 0 || quantityQtl > 100000 ||
          !allowedPayments.includes(paymentMethod) || !buyerName || !/^\+?[0-9\s-]{10,16}$/.test(buyerPhone) || !deliveryAddress) {
        return res.status(400).json({ error: "Enter valid buyer details, delivery address, quantity and payment option." });
      }
      const listingRef = db.collection("produceListings").doc(listingId);
      const orderRef = db.collection("buyerOrders").doc();
      const result = await db.runTransaction(async tx => {
        const snap = await tx.get(listingRef);
        if (!snap.exists || snap.data().status !== "open") throw Object.assign(new Error("This crop listing is no longer available."), { statusCode: 404 });
        const item = snap.data();
        if (item.sellerUid === user.uid) {
          throw Object.assign(new Error("You cannot place an order on your own listing."), { statusCode: 403 });
        }
        const remaining = Number(item.remainingQtl);
        const pricePerQtl = Number(item.pricePerQtl);
        if (!item.sellerUid || !Number.isFinite(remaining) || remaining <= 0 ||
            !Number.isFinite(pricePerQtl) || pricePerQtl <= 0) {
          throw Object.assign(new Error("This listing has invalid availability or pricing and cannot be ordered."), { statusCode: 409 });
        }
        if (quantityQtl > remaining) throw Object.assign(new Error("Only " + remaining + " quintals are currently available."), { statusCode: 400 });
        const amount = Math.round(quantityQtl * pricePerQtl * 100) / 100;
        tx.update(listingRef, {
          remainingQtl: Math.round((remaining - quantityQtl) * 100) / 100,
          status: remaining - quantityQtl <= 0 ? "fulfilled" : "open",
          updatedAt: getAdmin().firestore.FieldValue.serverTimestamp()
        });
        const order = {
          listingId, crop: item.crop, quantityQtl, pricePerQtl, totalAmount: amount,
          buyerUid: user.uid, sellerUid: item.sellerUid, sellerName: item.sellerName || "Farmer",
          district: item.district, village: item.village || "", status: "requested",
          buyerName, buyerPhone, deliveryAddress, deliveryNotes,
          paymentMethod, paymentStatus: "pending_manual",
          createdAt: getAdmin().firestore.FieldValue.serverTimestamp()
        };
        tx.set(orderRef, order);
        return { id: orderRef.id, ...order };
      });
      return res.status(201).json({ order: result, message: "Order request sent to the farmer. Payment is not collected by AGRIGROW; coordinate payment directly with the seller." });
    }
    res.setHeader("Allow", "GET, POST, PUT");
    return res.status(405).json({ error: "Method not allowed" });
  } catch (error) { return sendError(res, error); }
};
