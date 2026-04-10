// ── TASKS ────────────────────────────────────────────────────
const express = require("express");
const router  = express.Router();
const pool    = require("../config/db");

// GET tasks for a user
router.get("/", async (req, res) => {
  try {
    const { assigned_to, request_id, status } = req.query;
    let q = `
      SELECT t.*, u.name AS assignee_name, r.subject AS request_subject
      FROM   tasks    t
      JOIN   users    u ON u.id = t.assigned_to
      JOIN   requests r ON r.id = t.request_id
      WHERE  1=1
    `;
    const params = [];
    if (assigned_to) { params.push(assigned_to); q += ` AND t.assigned_to=$${params.length}`; }
    if (request_id)  { params.push(request_id);  q += ` AND t.request_id=$${params.length}`; }
    if (status)      { params.push(status);      q += ` AND t.status=$${params.length}`; }
    q += " ORDER BY t.due_date ASC NULLS LAST, t.created_at DESC";
    const { rows } = await pool.query(q, params);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST create task
router.post("/", async (req, res) => {
  try {
    const { request_id, assigned_to, title, description, due_date } = req.body;
    if (!request_id || !assigned_to || !title)
      return res.status(400).json({ error: "request_id, assigned_to, title required" });
    const { rows } = await pool.query(
      `INSERT INTO tasks (request_id, assigned_to, title, description, due_date)
       VALUES ($1,$2,$3,$4,$5) RETURNING *`,
      [request_id, assigned_to, title, description || null, due_date || null]
    );
    // Notify assignee
    await pool.query(
      "INSERT INTO notifications (user_id, type, title, body) VALUES ($1,'task_assigned',$2,$3)",
      [assigned_to, "New task assigned", `Task: ${title}`]
    );
    res.status(201).json({ message: "Task created", task: rows[0] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PATCH update task status
router.patch("/:id", async (req, res) => {
  try {
    const { status, title, description, due_date } = req.body;
    const { rows } = await pool.query(
      `UPDATE tasks SET
         status      = COALESCE($1, status),
         title       = COALESCE($2, title),
         description = COALESCE($3, description),
         due_date    = COALESCE($4, due_date)
       WHERE id = $5 RETURNING *`,
      [status, title, description, due_date, req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: "Task not found" });
    res.json({ message: "Task updated", task: rows[0] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE task
router.delete("/:id", async (req, res) => {
  try {
    const { rowCount } = await pool.query("DELETE FROM tasks WHERE id=$1", [req.params.id]);
    if (!rowCount) return res.status(404).json({ error: "Task not found" });
    res.json({ message: "Task deleted" });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
