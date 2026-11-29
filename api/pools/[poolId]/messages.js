const { getAdmin, requireRole, sendError } = require("../../_lib/firebase");

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  try {
    const user = await requireRole(req, "farmer");
    const db = getAdmin().firestore();
    const poolRef = db.collection("truckPools").doc(String(req.query.poolId || ""));
    const poolSnap = await poolRef.get();
    if (!poolSnap.exists) return res.status(404).json({ error: "Truck pool not found" });
    const pool = poolSnap.data();
    if (!(pool.memberUids || []).includes(user.uid)) return res.status(403).json({ error: "Join this truck pool before accessing its messages" });

    const messagesRef = poolRef.collection("messages");
    if (req.method === "GET") {
      const snapshot = await messagesRef.orderBy("createdAt", "asc").limitToLast(50).get();
      return res.status(200).json({ messages: snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) });
    }
    if (req.method === "POST") {
      const text = String((req.body || {}).text || "").trim().slice(0, 1000);
      if (!text) return res.status(400).json({ error: "Message cannot be empty" });
      const message = {
        uid: user.uid,
        senderName: String(user.name || user.email || "Farmer").slice(0, 80),
        text,
        createdAt: getAdmin().firestore.FieldValue.serverTimestamp()
      };
      const ref = await messagesRef.add(message);
      return res.status(201).json({ message: { id: ref.id, ...message } });
    }
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ error: "Method not allowed" });
  } catch (error) {
    return sendError(res, error);
  }
};
