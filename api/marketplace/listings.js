const { getAdmin, requireUser, requireRole, sendError } = require("../_lib/firebase");

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  try {
    const user = await requireUser(req);
    const db = getAdmin().firestore();
    if (req.method === "GET") {
      await requireRole(req, "buyer");
      const snap = await db.collection("produceListings").where("status", "==", "open").limit(100).get();
      const listings = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      return res.status(200).json({ listings });
    }
    if (req.method === "POST") {
      await requireRole(req, "farmer");
      const body = req.body || {};
      const crop = String(body.crop || "").trim().slice(0, 50);
      const quantityQtl = Number(body.quantityQtl);
      const pricePerQtl = Number(body.pricePerQtl);
      const district = String(body.district || "").trim().slice(0, 80);
      const village = String(body.village || "").trim().slice(0, 80);
      if (!crop || !district || !Number.isFinite(quantityQtl) || quantityQtl <= 0 || quantityQtl > 100000 ||
          !Number.isFinite(pricePerQtl) || pricePerQtl <= 0 || pricePerQtl > 10000000) {
        return res.status(400).json({ error: "Enter a crop, district, available quantity and valid price." });
      }
      const profile = await db.collection("farmers").doc(user.uid).get();
      const listing = {
        crop, quantityQtl, remainingQtl: quantityQtl, pricePerQtl, district, village,
        sellerUid: user.uid,
        sellerName: profile.exists ? profile.data().displayName || "AGRIGROW farmer" : "AGRIGROW farmer",
        status: "open",
        createdAt: getAdmin().firestore.FieldValue.serverTimestamp(),
        updatedAt: getAdmin().firestore.FieldValue.serverTimestamp()
      };
      const ref = await db.collection("produceListings").add(listing);
      return res.status(201).json({ listing: { id: ref.id, ...listing } });
    }
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ error: "Method not allowed" });
  } catch (error) { return sendError(res, error); }
};
