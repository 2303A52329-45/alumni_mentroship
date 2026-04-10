const express = require("express");
const router  = express.Router();
const pool    = require("../config/db");


// 🔹 GET all institutions
router.get("/", async (req, res) => {
  try {
    const { rows } = await pool.query(
      "SELECT * FROM institutions ORDER BY name ASC"
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});


// 🔹 GET single institution with stats
router.get("/:id", async (req, res) => {
  try {
    const instId = req.params.id;

    const inst = await pool.query(
      "SELECT * FROM institutions WHERE id = $1",
      [instId]
    );

    if (!inst.rows.length) {
      return res.status(404).json({ error: "Institution not found" });
    }

    const stats = await pool.query(`
      SELECT
        COUNT(*) FILTER (WHERE role = 'alumni')  AS alumni_count,
        COUNT(*) FILTER (WHERE role = 'student') AS student_count
      FROM users
      WHERE institution_id = $1 AND is_active = TRUE
    `, [instId]);

    const slots = await pool.query(`
      SELECT COUNT(*) AS open_slots
      FROM slots s
      JOIN users u ON u.id = s.alumni_id
      WHERE u.institution_id = $1
        AND s.is_open = TRUE
        AND (s.expires_at IS NULL OR s.expires_at > NOW())
    `, [instId]);

    res.json({
      ...inst.rows[0],
      ...stats.rows[0],
      ...slots.rows[0],
    });

  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});


// 🔹 GET alumni of an institution
router.get("/:id/alumni", async (req, res) => {
  try {
    const instId = req.params.id;

    const { rows } = await pool.query(`
      SELECT u.id, u.name, u.bio, u.company, u.graduation_year,
             u.skills, u.reputation_score, u.avatar_url,
             COUNT(s.id) FILTER (WHERE s.is_open = TRUE) AS open_slots
      FROM users u
      LEFT JOIN slots s ON s.alumni_id = u.id
      WHERE u.institution_id = $1
        AND u.role = 'alumni'
        AND u.is_active = TRUE
      GROUP BY u.id
      ORDER BY u.reputation_score DESC
    `, [instId]);

    res.json(rows);

  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});


// 🔹 GET open slots for an institution
router.get("/:id/slots", async (req, res) => {
  try {
    const instId = req.params.id;
    const { type } = req.query;

    let q = `
      SELECT s.*, u.name AS alumni_name, u.company, u.reputation_score,
             u.graduation_year, u.skills AS alumni_skills
      FROM slots s
      JOIN users u ON u.id = s.alumni_id
      WHERE u.institution_id = $1
        AND s.is_open = TRUE
        AND (s.expires_at IS NULL OR s.expires_at > NOW())
    `;

    const params = [instId];

    if (type) {
      params.push(type);
      q += ` AND s.slot_type = $${params.length}`;
    }

    q += " ORDER BY u.reputation_score DESC, s.created_at DESC";

    const { rows } = await pool.query(q, params);
    res.json(rows);

  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});


// 🔹 ADD new institution
router.post("/", async (req, res) => {
  try {
    const { name, short_name, city, state, country } = req.body;

    if (!name) {
      return res.status(400).json({ error: "name is required" });
    }

    const { rows } = await pool.query(
      `INSERT INTO institutions (name, short_name, city, state, country)
       VALUES ($1,$2,$3,$4,$5)
       RETURNING *`,
      [
        name,
        short_name || null,
        city || null,
        state || null,
        country || "India"
      ]
    );

    res.status(201).json({
      message: "Institution added",
      institution: rows[0]
    });

  } catch (err) {
    if (err.code === "23505") {
      return res.status(409).json({ error: "Institution already exists" });
    }
    res.status(500).json({ error: err.message });
  }
});


module.exports = router;