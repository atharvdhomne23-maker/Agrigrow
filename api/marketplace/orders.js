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
    if (req.method === "POST") {
      await requireRole(req, "buyer");
      const body = req.body || {};
      const listingId = String(body.listingId || "").trim();
      const quantityQtl = Number(body.quantityQtl);
      if (!listingId || !Number.isFinite(quantityQtl) || quantityQtl <= 0 || quantityQtl > 100000) {
        return res.status(400).json({ error: "Enter a valid order quantity." });
      }
      const listingRef = db.collection("produceListings").doc(listingId);
      const orderRef = db.collection("buyerOrders").doc();
      const result = await db.runTransaction(async tx => {
        const snap = await tx.get(listingRef);
        if (!snap.exists || snap.data().status !== "open") throw Object.assign(new Error("This crop listing is no longer available."), { statusCode: 404 });
        const item = snap.data();
        const remaining = Number(item.remainingQtl || 0);
        if (quantityQtl > remaining) throw Object.assign(new Error("Only " + remaining + " quintals are currently available."), { statusCode: 400 });
        const amount = Math.round(quantityQtl * Number(item.pricePerQtl) * 100) / 100;
        tx.update(listingRef, {
          remainingQtl: Math.round((remaining - quantityQtl) * 100) / 100,
          status: remaining - quantityQtl <= 0 ? "fulfilled" : "open",
          updatedAt: getAdmin().firestore.FieldValue.serverTimestamp()
        });
        const order = {
          listingId, crop: item.crop, quantityQtl, pricePerQtl: Number(item.pricePerQtl), totalAmount: amount,
          buyerUid: user.uid, sellerUid: item.sellerUid, sellerName: item.sellerName || "Farmer",
          district: item.district, village: item.village || "", status: "requested",
          createdAt: getAdmin().firestore.FieldValue.serverTimestamp()
        };
        tx.set(orderRef, order);
        return { id: orderRef.id, ...order };
      });
      return res.status(201).json({ order: result, message: "Purchase request sent to the farmer. Payment is arranged directly with the seller." });
    }
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ error: "Method not allowed" });
  } catch (error) { return sendError(res, error); }
};
