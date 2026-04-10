const express = require("express");
const router  = express.Router();
const pool    = require("../config/db");

// GET reviews for a user (reviewee)
router.get("/", async (req, res) => {
  try {
    const { reviewee_id, reviewer_id } = req.query;
    let q = `
      SELECT rv.*, u.name AS reviewer_name, r.subject AS request_subject
      FROM   reviews  rv
      JOIN   users    u  ON u.id  = rv.reviewer_id
      JOIN   requests r  ON r.id  = rv.request_id
      WHERE  1=1
    `;
    const params = [];
    if (reviewee_id) { params.push(reviewee_id); q += ` AND rv.reviewee_id=$${params.length}`; }
    if (reviewer_id) { params.push(reviewer_id); q += ` AND rv.reviewer_id=$${params.length}`; }
    q += " ORDER BY rv.created_at DESC";
    const { rows } = await pool.query(q, params);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST submit review (after completed session)
router.post("/", async (req, res) => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { request_id, reviewer_id, reviewee_id, rating, comment } = req.body;
    if (!request_id || !reviewer_id || !reviewee_id || !rating)
      return res.status(400).json({ error: "request_id, reviewer_id, reviewee_id, rating required" });
    if (rating < 1 || rating > 5)
      return res.status(400).json({ error: "Rating must be 1–5" });

    // Verify request is completed
    const reqRow = await client.query("SELECT status FROM requests WHERE id=$1", [request_id]);
    if (!reqRow.rows.length || reqRow.rows[0].status !== "completed")
      return res.status(409).json({ error: "Can only review completed sessions" });

    const { rows } = await client.query(
      `INSERT INTO reviews (request_id, reviewer_id, reviewee_id, rating, comment)
       VALUES ($1,$2,$3,$4,$5) RETURNING *`,
      [request_id, reviewer_id, reviewee_id, rating, comment || null]
    );

    // Recalculate reviewee reputation (rolling average)
    await client.query(`
      UPDATE users
      SET    reputation_score = (
               SELECT LEAST(GREATEST(AVG(rating) * 20, 0), 100)
               FROM   reviews
               WHERE  reviewee_id = $1
             )
      WHERE  id = $1
    `, [reviewee_id]);

    // Notify reviewee
    await client.query(
      "INSERT INTO notifications (user_id, type, title, body) VALUES ($1,'review_received',$2,$3)",
      [reviewee_id, "You received a review", `Rating: ${rating}/5 — ${comment || ""}`]
    );

    await client.query("COMMIT");
    res.status(201).json({ message: "Review submitted", review: rows[0] });
  } catch (err) {
    await client.query("ROLLBACK");
    if (err.code === "23505") return res.status(409).json({ error: "You already reviewed this session" });
    res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
});

module.exports = router;
