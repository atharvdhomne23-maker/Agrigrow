const { getAdmin, requireRole, sendError } = require("../_lib/firebase");

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  try {
    const user = await requireRole(req, "farmer");
    const db = getAdmin().firestore();
    const ref = db.collection("farmers").doc(user.uid).collection("sales");

    if (req.method === "GET") {
      // Read the complete sale history so dashboard totals never silently stop at 100 records.
      const snapshot = await ref.orderBy("soldOn", "desc").get();
      const sales = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      const summary = sales.reduce((acc, sale) => {
        acc.salesCount += 1;
        acc.totalQuantityQtl += Number(sale.quantityQtl) || 0;
        acc.grossValue += Number(sale.grossValue) || 0;
        acc.transportCost += Number(sale.transportCost) || 0;
        acc.netValue += Number(sale.netValue) || 0;
        return acc;
      }, { salesCount: 0, totalQuantityQtl: 0, grossValue: 0, transportCost: 0, netValue: 0 });
      return res.status(200).json({ sales, summary });
    }

    if (req.method === "POST") {
      const body = req.body || {};
      const crop = String(body.crop || "").trim().slice(0, 50);
      const quantityQtl = Number(body.quantityQtl);
      const pricePerQtl = Number(body.pricePerQtl);
      const transportCost = Number(body.transportCost || 0);
      const soldOn = String(body.soldOn || "");
      const parsedSoldOn = new Date(soldOn + "T00:00:00.000Z");
      const validSoldOn = /^\d{4}-\d{2}-\d{2}$/.test(soldOn) &&
        Number.isFinite(parsedSoldOn.getTime()) && parsedSoldOn.toISOString().slice(0, 10) === soldOn;
      if (!crop || !Number.isFinite(quantityQtl) || quantityQtl <= 0 || quantityQtl > 100000 ||
          !Number.isFinite(pricePerQtl) || pricePerQtl <= 0 || pricePerQtl > 10000000 ||
          !Number.isFinite(transportCost) || transportCost < 0 || transportCost > 10000000 ||
          !validSoldOn) {
        return res.status(400).json({ error: "Enter a valid crop, quantity, price, transport cost and sale date." });
      }
      const grossValue = Math.round(quantityQtl * pricePerQtl * 100) / 100;
      const netValue = Math.round((grossValue - transportCost) * 100) / 100;
      const sale = { crop, quantityQtl, pricePerQtl, transportCost, soldOn, grossValue, netValue,
        createdAt: getAdmin().firestore.FieldValue.serverTimestamp() };
      const doc = await ref.add(sale);
      return res.status(201).json({ sale: { id: doc.id, ...sale } });
    }

    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ error: "Method not allowed" });
  } catch (error) {
    return sendError(res, error);
  }
};
