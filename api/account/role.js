const { getAdmin, requireUser, sendError } = require("../_lib/firebase");

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  try {
    const user = await requireUser(req);
    const ref = getAdmin().firestore().collection("users").doc(user.uid);
    if (req.method === "GET") {
      const snap = await ref.get();
      return res.status(200).json({ role: snap.exists ? snap.data().role || null : null });
    }
    if (req.method === "PUT") {
      const role = String((req.body || {}).role || "");
      if (!["farmer", "buyer"].includes(role)) {
        return res.status(400).json({ error: "Choose either farmer or buyer." });
      }
      await ref.set({
        role,
        email: user.email || "",
        updatedAt: getAdmin().firestore.FieldValue.serverTimestamp()
      }, { merge: true });
      return res.status(200).json({ role, message: "Account mode updated." });
    }
    res.setHeader("Allow", "GET, PUT");
    return res.status(405).json({ error: "Method not allowed" });
  } catch (error) {
    return sendError(res, error);
  }
};
