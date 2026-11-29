const admin = require("firebase-admin");

function getAdmin() {
  if (!process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    const error = new Error("Firebase Admin is not configured. Add FIREBASE_SERVICE_ACCOUNT_JSON in Vercel Environment Variables.");
    error.statusCode = 503;
    throw error;
  }

  if (!admin.apps.length) {
    let serviceAccount;
    try {
      serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
    } catch {
      const error = new Error("FIREBASE_SERVICE_ACCOUNT_JSON must contain valid service-account JSON.");
      error.statusCode = 500;
      throw error;
    }
    admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
  }
  return admin;
}

async function requireUser(req) {
  const header = req.headers.authorization || "";
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    const error = new Error("Sign in first. A Firebase ID token is required.");
    error.statusCode = 401;
    throw error;
  }
  const firebase = getAdmin();
  try {
    return await firebase.auth().verifyIdToken(match[1]);
  } catch {
    const error = new Error("Your sign-in session is invalid or expired. Please sign in again.");
    error.statusCode = 401;
    throw error;
  }
}

async function requireRole(req, expectedRole) {
  const user = await requireUser(req);
  const snapshot = await getAdmin().firestore().collection("users").doc(user.uid).get();
  const role = snapshot.exists ? snapshot.data().role : null;
  if (!role) {
    const error = new Error("Choose your AGRIGROW account type to continue.");
    error.statusCode = 403;
    throw error;
  }
  if (role !== expectedRole) {
    const error = new Error("This area is only available to " + expectedRole + " accounts.");
    error.statusCode = 403;
    throw error;
  }
  return { ...user, appRole: role };
}

function sendError(res, error) {
  const status = Number(error.statusCode) || 500;
  if (status >= 500) console.error("AGRIGROW API error:", error.message);
  return res.status(status).json({ error: status >= 500 ? "The service is temporarily unavailable." : error.message });
}

module.exports = { getAdmin, requireUser, requireRole, sendError };
