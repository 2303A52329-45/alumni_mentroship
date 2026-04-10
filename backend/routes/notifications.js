const express = require("express");
const router  = express.Router();
const pool    = require("../config/db");

// GET notifications for a user
router.get("/:userId", async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT * FROM notifications
       WHERE  user_id = $1
       ORDER  BY created_at DESC
       LIMIT  50`,
      [req.params.userId]
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PATCH mark all as read
router.patch("/:userId/read-all", async (req, res) => {
  try {
    await pool.query(
      "UPDATE notifications SET is_read=TRUE WHERE user_id=$1 AND is_read=FALSE",
      [req.params.userId]
    );
    res.json({ message: "All notifications marked as read" });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PATCH mark single notification as read
router.patch("/:id/read", async (req, res) => {
  try {
    const { rows } = await pool.query(
      "UPDATE notifications SET is_read=TRUE WHERE id=$1 RETURNING *",
      [req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: "Notification not found" });
    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
