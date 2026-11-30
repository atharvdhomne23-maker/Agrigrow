const { getAdmin, requireRole, sendError } = require("../_lib/firebase");

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  try {
    const user = await requireRole(req, "farmer");
    const db = getAdmin().firestore();
    const ref = db.collection("farmers").doc(user.uid);

    if (req.method === "GET") {
      const snapshot = await ref.get();
      return res.status(200).json({ profile: snapshot.exists ? snapshot.data() : null, uid: user.uid });
    }

    if (req.method === "PUT") {
      const body = req.body || {};
      const profile = {
        displayName: String(body.displayName || "").trim().slice(0, 80),
        district: String(body.district || "").trim().slice(0, 80),
        village: String(body.village || "").trim().slice(0, 80),
        preferredLanguage: ["en", "mr", "hi"].includes(body.preferredLanguage) ? body.preferredLanguage : "en",
        updatedAt: getAdmin().firestore.FieldValue.serverTimestamp()
      };
      if (!profile.displayName) return res.status(400).json({ error: "displayName is required" });
      // Preserve the original profile creation time when farmers edit their details.
      const existingProfile = await ref.get();
      const profileToSave = { ...profile, uid: user.uid };
      if (!existingProfile.exists) {
        profileToSave.createdAt = getAdmin().firestore.FieldValue.serverTimestamp();
      }
      await ref.set(profileToSave, { merge: true });
      return res.status(200).json({ profile: { ...profile, uid: user.uid } });
    }

    res.setHeader("Allow", "GET, PUT");
    return res.status(405).json({ error: "Method not allowed" });
  } catch (error) {
    return sendError(res, error);
  }
};
