const { getAdmin, requireRole, sendError } = require("../_lib/firebase");

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  try {
    const user = await requireRole(req, "farmer");
    const db = getAdmin().firestore();
    const ref = db.collection("truckPools").doc(String(req.query.poolId || ""));

    if (req.method === "GET") {
      const snapshot = await ref.get();
      if (!snapshot.exists) return res.status(404).json({ error: "Truck pool not found" });
      const data = snapshot.data();
      return res.status(200).json({ pool: {
        id: snapshot.id, crop: data.crop, district: data.district, mandi: data.mandi,
        quantityQtl: data.quantityQtl, departureDate: data.departureDate,
        memberCount: data.memberCount, status: data.status
      } });
    }

    if (req.method === "POST") {
      let result;
      await db.runTransaction(async tx => {
        const snapshot = await tx.get(ref);
        if (!snapshot.exists) {
          const error = new Error("Truck pool not found"); error.statusCode = 404; throw error;
        }
        const pool = snapshot.data();
        if (pool.status !== "open") {
          const error = new Error("This truck pool is no longer open"); error.statusCode = 409; throw error;
        }
        const members = Array.isArray(pool.memberUids) ? pool.memberUids : [];
        if (!members.includes(user.uid)) {
          if (members.length >= 4) {
            const error = new Error("This pool is full"); error.statusCode = 409; throw error;
          }
          members.push(user.uid);
          tx.update(ref, { memberUids: members, memberCount: members.length, updatedAt: getAdmin().firestore.FieldValue.serverTimestamp() });
        }
        result = {
          id: snapshot.id, crop: pool.crop, district: pool.district, mandi: pool.mandi,
          quantityQtl: pool.quantityQtl, departureDate: pool.departureDate,
          memberCount: members.length, status: pool.status
        };
      });
      return res.status(200).json({ pool: result });
    }

    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ error: "Method not allowed" });
  } catch (error) {
    return sendError(res, error);
  }
};
