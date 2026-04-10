const express = require("express");
const router = express.Router();
const pool = require("../config/db");


// 🔹 Helper: Get or create institution
async function getInstitutionId(college) {
  if (!college) return null;

  const inst = await pool.query(
    "SELECT id FROM institutions WHERE name = $1",
    [college]
  );

  if (inst.rows.length > 0) {
    return inst.rows[0].id;
  }

  const newInst = await pool.query(
    "INSERT INTO institutions (name) VALUES ($1) RETURNING id",
    [college]
  );

  return newInst.rows[0].id;
}


// 🔹 LOGIN user
router.post("/login", async (req, res) => {
  try {
    const { id, password } = req.body;

    if (!id || !password) {
      return res.status(400).json({ error: "User ID and password are required" });
    }

    const { rows } = await pool.query(
      `SELECT u.*, i.name AS institution
       FROM users u
       LEFT JOIN institutions i ON u.institution_id = i.id
       WHERE u.id = $1`,
      [id]
    );

    if (!rows.length || rows[0].password !== password) {
      return res.status(401).json({ error: "Invalid User ID or password" });
    }

    const user = rows[0];
    delete user.password;
    res.json(user);

  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});


// 🔹 GET all users
router.get("/", async (req, res) => {
  try {
    const { role } = req.query;

    let q = `
      SELECT u.id, u.name, u.email, u.role, u.bio, u.company,
             u.graduation_year, u.skills, u.reputation_score,
             i.name AS institution, u.is_active, u.created_at
      FROM users u
      LEFT JOIN institutions i ON u.institution_id = i.id
      WHERE 1=1
    `;

    const params = [];

    if (role) {
      params.push(role);
      q += ` AND u.role = $${params.length}`;
    }

    q += " ORDER BY u.created_at DESC";

    const { rows } = await pool.query(q, params);
    res.json(rows);

  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});


// 🔹 GET single user
router.get("/:id", async (req, res) => {
  try {
    const { rows } = await pool.query(
      `
      SELECT u.*, i.name AS institution
      FROM users u
      LEFT JOIN institutions i ON u.institution_id = i.id
      WHERE u.id = $1
      `,
      [req.params.id]
    );

    if (!rows.length) {
      return res.status(404).json({ error: "User not found" });
    }

    res.json(rows[0]);

  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});


// 🔹 CREATE user
router.post("/", async (req, res) => {
  try {
    const {
      name,
      email,
      password,
      role,
      bio,
      company,
      graduation_year,
      skills,
      institution // frontend sends name
    } = req.body;

    if (!name || !email || !role || !password) {
      return res.status(400).json({
        error: "name, email, password, role required"
      });
    }

    const institution_id = await getInstitutionId(institution);

    const { rows } = await pool.query(
      `
      INSERT INTO users
      (name, email, password, role, bio, company, graduation_year, skills, institution_id)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
      RETURNING *
      `,
      [
        name,
        email,
        password,
        role,
        bio || null,
        company || null,
        graduation_year || null,
        skills || null,
        institution_id
      ]
    );

    res.status(201).json({
      message: "User created",
      user: rows[0]
    });

  } catch (err) {
    if (err.code === "23505") {
      return res.status(409).json({ error: "Email already exists" });
    }

    res.status(500).json({ error: err.message });
  }
});


// 🔹 UPDATE user
router.patch("/:id", async (req, res) => {
  try {
    const {
      name,
      bio,
      company,
      graduation_year,
      skills,
      avatar_url,
      institution,
      is_active
    } = req.body;

    const institution_id = institution
      ? await getInstitutionId(institution)
      : null;

    const { rows } = await pool.query(
      `
      UPDATE users SET
        name            = COALESCE($1, name),
        bio             = COALESCE($2, bio),
        company         = COALESCE($3, company),
        graduation_year = COALESCE($4, graduation_year),
        skills          = COALESCE($5, skills),
        avatar_url      = COALESCE($6, avatar_url),
        institution_id  = COALESCE($7, institution_id),
        is_active       = COALESCE($8, is_active)
      WHERE id = $9
      RETURNING *
      `,
      [
        name,
        bio,
        company,
        graduation_year,
        skills,
        avatar_url,
        institution_id,
        is_active,
        req.params.id
      ]
    );

    if (!rows.length) {
      return res.status(404).json({ error: "User not found" });
    }

    res.json({
      message: "User updated",
      user: rows[0]
    });

  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});


// 🔹 DELETE user
router.delete("/:id", async (req, res) => {
  try {
    const { rowCount } = await pool.query(
      "DELETE FROM users WHERE id = $1",
      [req.params.id]
    );

    if (!rowCount) {
      return res.status(404).json({ error: "User not found" });
    }

    res.json({ message: "User deleted" });

  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});


// 🔹 GET reviews
router.get("/:id/reviews", async (req, res) => {
  try {
    const { rows } = await pool.query(
      `
      SELECT r.*, u.name AS reviewer_name
      FROM reviews r
      JOIN users u ON u.id = r.reviewer_id
      WHERE r.reviewee_id = $1
      ORDER BY r.created_at DESC
      `,
      [req.params.id]
    );

    res.json(rows);

  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});


module.exports = router;