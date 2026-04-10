const express = require("express");
const router  = express.Router();
const pool    = require("../config/db");


// ─────────────────────────────────────────────
// 🔹 ADMIN / GLOBAL DASHBOARD
// ─────────────────────────────────────────────
router.get("/stats", async (req, res) => {
  try {
    const [users, slots, requests, reviews] = await Promise.all([
      pool.query(`
        SELECT COUNT(*) AS total,
               COUNT(*) FILTER (WHERE role='student') AS students,
               COUNT(*) FILTER (WHERE role='alumni')  AS alumni
        FROM users
      `),

      pool.query(`
        SELECT COUNT(*) AS total,
               COUNT(*) FILTER (WHERE is_open=TRUE) AS open
        FROM slots
      `),

      pool.query(`
        SELECT COUNT(*) AS total,
               COUNT(*) FILTER (WHERE status='pending')   AS pending,
               COUNT(*) FILTER (WHERE status='accepted')  AS accepted,
               COUNT(*) FILTER (WHERE status='completed') AS completed
        FROM requests
      `),

      pool.query(`
        SELECT ROUND(AVG(rating),2) AS avg_rating,
               COUNT(*) AS total
        FROM reviews
      `),
    ]);

    res.json({
      users:    users.rows[0],
      slots:    slots.rows[0],
      requests: requests.rows[0],
      reviews:  reviews.rows[0],
    });

  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});


// ─────────────────────────────────────────────
// 🔹 TOP ALUMNI (LEADERBOARD)
// ─────────────────────────────────────────────
router.get("/leaderboard", async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT u.id, u.name, u.company, u.reputation_score,
             COUNT(DISTINCT s.id) AS slots_created,
             COUNT(DISTINCT r.id) FILTER (WHERE r.status='completed') AS completed_sessions
      FROM users u
      LEFT JOIN slots s ON s.alumni_id = u.id
      LEFT JOIN requests r ON r.alumni_id = u.id
      WHERE u.role = 'alumni' AND u.is_active = TRUE
      GROUP BY u.id
      ORDER BY u.reputation_score DESC, completed_sessions DESC
      LIMIT 10
    `);

    res.json(rows);

  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});


// ─────────────────────────────────────────────
// 🎓 STUDENT DASHBOARD (NEW)
// ─────────────────────────────────────────────
router.get("/student/:id", async (req, res) => {
  try {
    const userId = req.params.id;

    // Get student info
    const user = await pool.query(
      "SELECT id, name, institution_id FROM users WHERE id=$1",
      [userId]
    );

    if (!user.rows.length) {
      return res.status(404).json({ error: "User not found" });
    }

    const institutionId = user.rows[0].institution_id;

    // Parallel queries
    const [
      openSlots,
      requests,
      completed,
      collegeStudents,
      recentTasks
    ] = await Promise.all([

      // Open slots
      pool.query(
        "SELECT COUNT(*) FROM slots WHERE is_open=TRUE"
      ),

      // Requests sent
      pool.query(
        "SELECT COUNT(*) FROM requests WHERE student_id=$1",
        [userId]
      ),

      // Completed sessions
      pool.query(
        "SELECT COUNT(*) FROM requests WHERE student_id=$1 AND status='completed'",
        [userId]
      ),

      // Students in same college
      pool.query(
        "SELECT COUNT(*) FROM users WHERE institution_id=$1",
        [institutionId]
      ),

      // Recent activity (tasks)
      pool.query(
        `SELECT id, title, description, status, created_at
         FROM tasks
         WHERE assigned_to=$1
         ORDER BY created_at DESC
         LIMIT 5`,
        [userId]
      )
    ]);

    res.json({
      name: user.rows[0].name,
      role: "student",
      openSlots: openSlots.rows[0].count,
      requestsSent: requests.rows[0].count,
      completedSessions: completed.rows[0].count,
      collegeStudents: collegeStudents.rows[0].count,
      recentTasks: recentTasks.rows
    });

  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});


module.exports = router;