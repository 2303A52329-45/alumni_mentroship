// const express = require("express");
// const router  = express.Router();
// const pool    = require("../config/db");

// // GET all open slots — supports ?type= ?alumni_id= ?institution= filters
// router.get("/", async (req, res) => {
//   try {
//     const { type, alumni_id, institution } = req.query;
//     let q = `
//       SELECT s.*, u.name AS alumni_name, u.company, u.reputation_score,
//              u.skills AS alumni_skills, u.institution, u.graduation_year
//       FROM   slots s
//       JOIN   users        u ON u.id = s.alumni_id
//       WHERE  s.is_open = TRUE
//         AND  (s.expires_at IS NULL OR s.expires_at > NOW())
//     `;
//     const params = [];
//     if (type)        { params.push(type);        q += ` AND s.slot_type   = $${params.length}`; }
//     if (alumni_id)   { params.push(alumni_id);   q += ` AND s.alumni_id   = $${params.length}`; }
//     if (institution) { params.push(institution); q += ` AND u.institution = $${params.length}`; }
//     q += " ORDER BY u.reputation_score DESC, s.created_at DESC";
//     const { rows } = await pool.query(q, params);
//     res.json(rows);
//   } catch (err) {
//     res.status(500).json({ error: err.message });
//   }
// });

// // GET single slot
// router.get("/:id", async (req, res) => {
//   try {
//     const { rows } = await pool.query(
//       `SELECT s.*, u.name AS alumni_name, u.company, u.reputation_score
//        FROM   slots s
//        JOIN   users        u ON u.id = s.alumni_id
//        WHERE  s.id = $1`,
//       [req.params.id]
//     );
//     if (!rows.length) return res.status(404).json({ error: "Slot not found" });
//     res.json(rows[0]);
//   } catch (err) {
//     res.status(500).json({ error: err.message });
//   }
// });

// // POST create slot (alumni only)
// router.post("/", async (req, res) => {
//   try {
//     const { alumni_id, slot_type, title, description, max_requests, duration_mins, expires_at } = req.body;
//     if (!alumni_id || !slot_type || !title)
//       return res.status(400).json({ error: "alumni_id, slot_type, title required" });

//     // Verify user is alumni
//     const user = await pool.query("SELECT role FROM users WHERE id = $1", [alumni_id]);
//     if (!user.rows.length || user.rows[0].role !== "alumni")
//       return res.status(403).json({ error: "Only alumni can create slots" });

//     const { rows } = await pool.query(
//       `INSERT INTO slots (alumni_id, slot_type, title, description, max_requests, duration_mins, expires_at)
//        VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
//       [alumni_id, slot_type, title, description || null, max_requests || 3, duration_mins || 30, expires_at || null]
//     );
//     res.status(201).json({ message: "Slot created", slot: rows[0] });
//   } catch (err) {
//     res.status(500).json({ error: err.message });
//   }
// });

// // PATCH update slot
// router.patch("/:id", async (req, res) => {
//   try {
//     const { title, description, max_requests, duration_mins, expires_at, is_open } = req.body;
//     const { rows } = await pool.query(
//       `UPDATE slots SET
//          title         = COALESCE($1, title),
//          description   = COALESCE($2, description),
//          max_requests  = COALESCE($3, max_requests),
//          duration_mins = COALESCE($4, duration_mins),
//          expires_at    = COALESCE($5, expires_at),
//          is_open       = COALESCE($6, is_open)
//        WHERE id = $7 RETURNING *`,
//       [title, description, max_requests, duration_mins, expires_at, is_open, req.params.id]
//     );
//     if (!rows.length) return res.status(404).json({ error: "Slot not found" });
//     res.json({ message: "Slot updated", slot: rows[0] });
//   } catch (err) {
//     res.status(500).json({ error: err.message });
//   }
// });

// // DELETE slot
// router.delete("/:id", async (req, res) => {
//   try {
//     const { rowCount } = await pool.query("DELETE FROM slots WHERE id = $1", [req.params.id]);
//     if (!rowCount) return res.status(404).json({ error: "Slot not found" });
//     res.json({ message: "Slot deleted" });
//   } catch (err) {
//     res.status(500).json({ error: err.message });
//   }
// });

// // GET slot stats (for alumni dashboard)
// router.get("/:id/stats", async (req, res) => {
//   try {
//     const { rows } = await pool.query(
//       `SELECT
//          COUNT(*)                                          AS total_requests,
//          COUNT(*) FILTER (WHERE r.status = 'pending')     AS pending,
//          COUNT(*) FILTER (WHERE r.status = 'accepted')    AS accepted,
//          COUNT(*) FILTER (WHERE r.status = 'completed')   AS completed,
//          AVG(rv.rating)                                   AS avg_rating
//        FROM   requests r
//        LEFT   JOIN reviews rv ON rv.request_id = r.id
//        WHERE  r.slot_id = $1`,
//       [req.params.id]
//     );
//     res.json(rows[0]);
//   } catch (err) {
//     res.status(500).json({ error: err.message });
//   }
// });

// module.exports = router;

const express = require("express");
const router  = express.Router();
const pool    = require("../config/db");

// GET all open slots — supports ?type= ?alumni_id= ?institution= filters
router.get("/", async (req, res) => {
  try {
    const { type, alumni_id, institution } = req.query;
    let q = `
      SELECT s.*, u.name AS alumni_name, u.company, u.reputation_score,
             u.skills AS alumni_skills, u.graduation_year
      FROM   slots s
      JOIN   users        u ON u.id = s.alumni_id
      WHERE  s.is_open = TRUE
        AND  (s.expires_at IS NULL OR s.expires_at > NOW())
    `;
    const params = [];
    if (type)      { params.push(type);      q += ` AND s.slot_type = $${params.length}`; }
    if (alumni_id) { params.push(alumni_id); q += ` AND s.alumni_id = $${params.length}`; }
    q += " ORDER BY u.reputation_score DESC, s.created_at DESC";
    const { rows } = await pool.query(q, params);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET single slot
router.get("/:id", async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT s.*, u.name AS alumni_name, u.company, u.reputation_score
       FROM   slots s
       JOIN   users        u ON u.id = s.alumni_id
       WHERE  s.id = $1`,
      [req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: "Slot not found" });
    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST create slot (alumni only)
router.post("/", async (req, res) => {
  try {
    const { alumni_id, slot_type, title, description, max_requests, duration_mins, expires_at } = req.body;
    if (!alumni_id || !slot_type || !title)
      return res.status(400).json({ error: "alumni_id, slot_type, title required" });

    const user = await pool.query("SELECT role FROM users WHERE id = $1", [alumni_id]);
    if (!user.rows.length || user.rows[0].role !== "alumni")
      return res.status(403).json({ error: "Only alumni can create slots" });

    const { rows } = await pool.query(
      `INSERT INTO slots (alumni_id, slot_type, title, description, max_requests, duration_mins, expires_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [alumni_id, slot_type, title, description || null, max_requests || 3, duration_mins || 30, expires_at || null]
    );
    res.status(201).json({ message: "Slot created", slot: rows[0] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PATCH update slot
router.patch("/:id", async (req, res) => {
  try {
    const { title, description, max_requests, duration_mins, expires_at, is_open } = req.body;
    const { rows } = await pool.query(
      `UPDATE slots SET
         title         = COALESCE($1, title),
         description   = COALESCE($2, description),
         max_requests  = COALESCE($3, max_requests),
         duration_mins = COALESCE($4, duration_mins),
         expires_at    = COALESCE($5, expires_at),
         is_open       = COALESCE($6, is_open)
       WHERE id = $7 RETURNING *`,
      [title, description, max_requests, duration_mins, expires_at, is_open, req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: "Slot not found" });
    res.json({ message: "Slot updated", slot: rows[0] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE slot
router.delete("/:id", async (req, res) => {
  try {
    const { rowCount } = await pool.query("DELETE FROM slots WHERE id = $1", [req.params.id]);
    if (!rowCount) return res.status(404).json({ error: "Slot not found" });
    res.json({ message: "Slot deleted" });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET slot stats
router.get("/:id/stats", async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT
         COUNT(*)                                          AS total_requests,
         COUNT(*) FILTER (WHERE r.status = 'pending')     AS pending,
         COUNT(*) FILTER (WHERE r.status = 'accepted')    AS accepted,
         COUNT(*) FILTER (WHERE r.status = 'completed')   AS completed,
         AVG(rv.rating)                                   AS avg_rating
       FROM   requests r
       LEFT   JOIN reviews rv ON rv.request_id = r.id
       WHERE  r.slot_id = $1`,
      [req.params.id]
    );
    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;