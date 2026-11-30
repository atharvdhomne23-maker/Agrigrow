const { getAdmin, requireRole, sendError } = require("../_lib/firebase");

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  try {
    const user = await requireRole(req, "farmer");
    const db = getAdmin().firestore();

    if (req.method === "GET") {
      const snapshot = await db.collection("truckPools").where("status", "==", "open").limit(50).get();
      const pools = snapshot.docs.map(doc => {
        const data = doc.data();
        return {
          id: doc.id, crop: data.crop, district: data.district, mandi: data.mandi,
          quantityQtl: data.quantityQtl, departureDate: data.departureDate,
          memberCount: data.memberCount, status: data.status, createdAt: data.createdAt
        };
      });
      return res.status(200).json({ pools });
    }

    if (req.method === "POST") {
      const body = req.body || {};
      const crop = String(body.crop || "").trim().slice(0, 50);
      const district = String(body.district || "").trim().slice(0, 80);
      const mandi = String(body.mandi || "").trim().slice(0, 100);
      const quantityQtl = Number(body.quantityQtl);
      const departureDate = String(body.departureDate || "").trim().slice(0, 30);
      const parsedDepartureDate = departureDate ? new Date(departureDate + "T00:00:00.000Z") : null;
      const validDepartureDate = !departureDate ||
        (/^\\d{4}-\\d{2}-\\d{2}$/.test(departureDate) && Number.isFinite(parsedDepartureDate.getTime()) &&
         parsedDepartureDate.toISOString().slice(0, 10) === departureDate);
      if (!crop || !district || !mandi || !validDepartureDate || !Number.isFinite(quantityQtl) || quantityQtl <= 0 || quantityQtl > 10000) {
        return res.status(400).json({ error: "Provide a crop, district, mandi and a valid quantity (0-10,000 quintals)." });
      }

      const pool = {
        crop, district, mandi, quantityQtl,
        departureDate,
        ownerUid: user.uid,
        memberUids: [user.uid],
        memberCount: 1,
        status: "open",
        createdAt: getAdmin().firestore.FieldValue.serverTimestamp(),
        updatedAt: getAdmin().firestore.FieldValue.serverTimestamp()
      };
      const ref = await db.collection("truckPools").add(pool);
      return res.status(201).json({ pool: { id: ref.id, ...pool } });
    }

    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ error: "Method not allowed" });
  } catch (error) {
    return sendError(res, error);
  }
};
