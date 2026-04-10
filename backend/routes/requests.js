// const express = require("express");
// const router  = express.Router();
// const pool    = require("../config/db");

// // ── helper: notify a user ────────────────────────────────────
// async function notify(client, userId, type, title, body) {
//   await client.query(
//     "INSERT INTO notifications (user_id, type, title, body) VALUES ($1,$2,$3,$4)",
//     [userId, type, title, body]
//   );
// }

// // GET requests (filter by student_id, alumni_id, status)
// router.get("/", async (req, res) => {
//   try {
//     const { student_id, alumni_id, status } = req.query;
//     let q = `
//       SELECT r.*,
//              s.name  AS student_name,
//              a.name  AS alumni_name,
//              sl.title AS slot_title,
//              sl.slot_type
//       FROM   requests    r
//       JOIN   users       s  ON s.id  = r.student_id
//       JOIN   users       a  ON a.id  = r.alumni_id
//       JOIN   slots sl ON sl.id = r.slot_id
//       WHERE  1=1
//     `;
//     const params = [];
//     if (student_id) { params.push(student_id); q += ` AND r.student_id = $${params.length}`; }
//     if (alumni_id)  { params.push(alumni_id);  q += ` AND r.alumni_id  = $${params.length}`; }
//     if (status)     { params.push(status);     q += ` AND r.status     = $${params.length}`; }
//     q += " ORDER BY r.priority_score DESC, r.created_at ASC";
//     const { rows } = await pool.query(q, params);
//     res.json(rows);
//   } catch (err) {
//     res.status(500).json({ error: err.message });
//   }
// });

// // GET single request
// router.get("/:id", async (req, res) => {
//   try {
//     const { rows } = await pool.query(
//       `SELECT r.*,
//               s.name  AS student_name, s.email AS student_email,
//               a.name  AS alumni_name,  a.email AS alumni_email,
//               sl.title AS slot_title,  sl.slot_type, sl.duration_mins
//        FROM   requests     r
//        JOIN   users        s  ON s.id  = r.student_id
//        JOIN   users        a  ON a.id  = r.alumni_id
//        JOIN   slots sl ON sl.id = r.slot_id
//        WHERE  r.id = $1`,
//       [req.params.id]
//     );
//     if (!rows.length) return res.status(404).json({ error: "Request not found" });
//     res.json(rows[0]);
//   } catch (err) {
//     res.status(500).json({ error: err.message });
//   }
// });

// // POST submit a new request (student → slot)
// router.post("/", async (req, res) => {
//   const client = await pool.connect();
//   try {
//     await client.query("BEGIN");
//     const { student_id, slot_id, subject, message, attachments } = req.body;
//     if (!student_id || !slot_id || !subject || !message)
//       return res.status(400).json({ error: "student_id, slot_id, subject, message required" });

//     // Verify student role
//     const uRow = await client.query("SELECT role, reputation_score FROM users WHERE id = $1", [student_id]);
//     if (!uRow.rows.length || uRow.rows[0].role !== "student")
//       return res.status(403).json({ error: "Only students can submit requests" });

//     // Get slot and check capacity
//     const slRow = await client.query(
//       "SELECT * FROM slots WHERE id = $1 FOR UPDATE",
//       [slot_id]
//     );
//     if (!slRow.rows.length)
//       return res.status(404).json({ error: "Slot not found" });
//     const slot = slRow.rows[0];
//     if (!slot.is_open)
//       return res.status(409).json({ error: "Slot is closed" });
//     if (slot.current_count >= slot.max_requests)
//       return res.status(409).json({ error: "Slot is full" });
//     if (slot.expires_at && new Date(slot.expires_at) < new Date())
//       return res.status(409).json({ error: "Slot has expired" });

//     // Check duplicate pending request
//     const dup = await client.query(
//       "SELECT id FROM requests WHERE student_id=$1 AND slot_id=$2 AND status='pending'",
//       [student_id, slot_id]
//     );
//     if (dup.rows.length)
//       return res.status(409).json({ error: "You already have a pending request for this slot" });

//     // Compute priority score
//     const now = new Date();
//     const repScore = parseFloat(uRow.rows[0].reputation_score) || 50;
//     const priority = parseFloat((repScore).toFixed(2));  // base; grows with age via cron

//     // Insert request
//     const { rows } = await client.query(
//       `INSERT INTO requests
//          (student_id, slot_id, alumni_id, subject, message, attachments, priority_score)
//        VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
//       [student_id, slot_id, slot.alumni_id, subject, message, attachments || null, priority]
//     );

//     // Increment slot count; close if full
//     const newCount = slot.current_count + 1;
//     await client.query(
//       "UPDATE slots SET current_count=$1, is_open=$2 WHERE id=$3",
//       [newCount, newCount < slot.max_requests, slot_id]
//     );

//     // Notify alumni
//     await notify(client, slot.alumni_id, "request_received",
//       "New mentorship request",
//       `${uRow.rows[0].role === "student" ? "A student" : "Someone"} requested: ${subject}`
//     );

//     await client.query("COMMIT");
//     res.status(201).json({ message: "Request submitted", request: rows[0] });
//   } catch (err) {
//     await client.query("ROLLBACK");
//     res.status(500).json({ error: err.message });
//   } finally {
//     client.release();
//   }
// });

// // PATCH update request status (accept / reject / complete / cancel)
// router.patch("/:id/status", async (req, res) => {
//   const client = await pool.connect();
//   try {
//     await client.query("BEGIN");
//     const { status, scheduled_at } = req.body;
//     const allowed = ["accepted","rejected","completed","cancelled"];
//     if (!allowed.includes(status))
//       return res.status(400).json({ error: `status must be one of: ${allowed.join(", ")}` });

//     const reqRow = await client.query(
//       "SELECT * FROM requests WHERE id = $1 FOR UPDATE",
//       [req.params.id]
//     );
//     if (!reqRow.rows.length) return res.status(404).json({ error: "Request not found" });
//     const r = reqRow.rows[0];

//     const updates = { status, updated_at: new Date() };
//     if (status === "completed") updates.completed_at = new Date();
//     if (scheduled_at)           updates.scheduled_at  = scheduled_at;

//     const { rows } = await client.query(
//       `UPDATE requests
//        SET status=$1, scheduled_at=COALESCE($2,scheduled_at),
//            completed_at=COALESCE($3,completed_at)
//        WHERE id=$4 RETURNING *`,
//       [status, scheduled_at || null, status === "completed" ? new Date() : null, req.params.id]
//     );

//     // Re-open slot if rejected/cancelled
//     if (["rejected","cancelled"].includes(status)) {
//       await client.query(
//         "UPDATE slots SET current_count = GREATEST(current_count-1,0), is_open=TRUE WHERE id=$1",
//         [r.slot_id]
//       );
//     }

//     // Reputation adjustment on completion
//     if (status === "completed") {
//       await client.query(
//         "UPDATE users SET reputation_score = LEAST(reputation_score + 1, 100) WHERE id=$1",
//         [r.student_id]
//       );
//     }

//     // Notify student
//     const notifType = status === "accepted" ? "request_accepted" :
//                       status === "rejected" ? "request_rejected" : "info";
//     await notify(client, r.student_id, notifType,
//       `Your request was ${status}`,
//       `Your request "${r.subject}" has been ${status}.`
//     );

//     await client.query("COMMIT");
//     res.json({ message: `Request ${status}`, request: rows[0] });
//   } catch (err) {
//     await client.query("ROLLBACK");
//     res.status(500).json({ error: err.message });
//   } finally {
//     client.release();
//   }
// });

// // DELETE / cancel request (student withdraws)
// router.delete("/:id", async (req, res) => {
//   const client = await pool.connect();
//   try {
//     await client.query("BEGIN");
//     const reqRow = await client.query(
//       "SELECT * FROM requests WHERE id=$1 FOR UPDATE", [req.params.id]
//     );
//     if (!reqRow.rows.length) return res.status(404).json({ error: "Request not found" });
//     const r = reqRow.rows[0];
//     if (r.status !== "pending")
//       return res.status(409).json({ error: "Only pending requests can be cancelled" });

//     await client.query("UPDATE requests SET status='cancelled' WHERE id=$1", [req.params.id]);
//     await client.query(
//       "UPDATE slots SET current_count=GREATEST(current_count-1,0), is_open=TRUE WHERE id=$1",
//       [r.slot_id]
//     );
//     await client.query("COMMIT");
//     res.json({ message: "Request cancelled" });
//   } catch (err) {
//     await client.query("ROLLBACK");
//     res.status(500).json({ error: err.message });
//   } finally {
//     client.release();
//   }
// });

// module.exports = router;


const express = require("express");
const router  = express.Router();
const pool    = require("../config/db");

// ── helper: notify a user ────────────────────────────────────
async function notify(client, userId, type, title, body) {
  await client.query(
    "INSERT INTO notifications (user_id, type, title, body) VALUES ($1,$2,$3,$4)",
    [userId, type, title, body]
  );
}

// GET requests (filter by student_id, alumni_id, status)
router.get("/", async (req, res) => {
  try {
    const { student_id, alumni_id, status } = req.query;
    let q = `
      SELECT r.*,
             s.name   AS student_name,
             a.name   AS alumni_name,
             sl.title AS slot_title,
             sl.slot_type
      FROM   requests     r
      JOIN   users        s  ON s.id  = r.student_id
      JOIN   users        a  ON a.id  = r.alumni_id
      JOIN   slots sl ON sl.id = r.slot_id
      WHERE  1=1
    `;
    const params = [];
    if (student_id) { params.push(student_id); q += ` AND r.student_id = $${params.length}`; }
    if (alumni_id)  { params.push(alumni_id);  q += ` AND r.alumni_id  = $${params.length}`; }
    if (status)     { params.push(status);     q += ` AND r.status     = $${params.length}`; }
    q += " ORDER BY r.priority_score DESC, r.created_at ASC";
    const { rows } = await pool.query(q, params);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET single request
router.get("/:id", async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT r.*,
              s.name  AS student_name, s.email AS student_email,
              a.name  AS alumni_name,  a.email AS alumni_email,
              sl.title AS slot_title,  sl.slot_type, sl.duration_mins
       FROM   requests     r
       JOIN   users        s  ON s.id  = r.student_id
       JOIN   users        a  ON a.id  = r.alumni_id
       JOIN   slots sl ON sl.id = r.slot_id
       WHERE  r.id = $1`,
      [req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: "Request not found" });
    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST submit a new request (student → slot)
router.post("/", async (req, res) => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { student_id, slot_id, subject, message, attachments } = req.body;
    if (!student_id || !slot_id || !subject || !message)
      return res.status(400).json({ error: "student_id, slot_id, subject, message required" });

    const uRow = await client.query("SELECT role, reputation_score FROM users WHERE id = $1", [student_id]);
    if (!uRow.rows.length || uRow.rows[0].role !== "student")
      return res.status(403).json({ error: "Only students can submit requests" });

    const slRow = await client.query("SELECT * FROM slots WHERE id = $1 FOR UPDATE", [slot_id]);
    if (!slRow.rows.length) return res.status(404).json({ error: "Slot not found" });
    const slot = slRow.rows[0];
    if (!slot.is_open) return res.status(409).json({ error: "Slot is closed" });
    if (slot.current_count >= slot.max_requests) return res.status(409).json({ error: "Slot is full" });
    if (slot.expires_at && new Date(slot.expires_at) < new Date()) return res.status(409).json({ error: "Slot has expired" });

    const dup = await client.query(
      "SELECT id FROM requests WHERE student_id=$1 AND slot_id=$2 AND status='pending'",
      [student_id, slot_id]
    );
    if (dup.rows.length) return res.status(409).json({ error: "You already have a pending request for this slot" });

    const priority = parseFloat((parseFloat(uRow.rows[0].reputation_score) || 50).toFixed(2));

    const { rows } = await client.query(
      `INSERT INTO requests (student_id, slot_id, alumni_id, subject, message, attachments, priority_score)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [student_id, slot_id, slot.alumni_id, subject, message, attachments || null, priority]
    );

    const newCount = slot.current_count + 1;
    await client.query(
      "UPDATE slots SET current_count=$1, is_open=$2 WHERE id=$3",
      [newCount, newCount < slot.max_requests, slot_id]
    );

    await notify(client, slot.alumni_id, "request_received", "New mentorship request", `A student requested: ${subject}`);

    await client.query("COMMIT");
    res.status(201).json({ message: "Request submitted", request: rows[0] });
  } catch (err) {
    await client.query("ROLLBACK");
    res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
});

// PATCH update request status
router.patch("/:id/status", async (req, res) => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { status, scheduled_at } = req.body;
    const allowed = ["accepted","rejected","completed","cancelled"];
    if (!allowed.includes(status))
      return res.status(400).json({ error: `status must be one of: ${allowed.join(", ")}` });

    const reqRow = await client.query("SELECT * FROM requests WHERE id = $1 FOR UPDATE", [req.params.id]);
    if (!reqRow.rows.length) return res.status(404).json({ error: "Request not found" });
    const r = reqRow.rows[0];

    const { rows } = await client.query(
      `UPDATE requests SET status=$1, scheduled_at=COALESCE($2,scheduled_at),
         completed_at=COALESCE($3,completed_at) WHERE id=$4 RETURNING *`,
      [status, scheduled_at || null, status === "completed" ? new Date() : null, req.params.id]
    );

    if (["rejected","cancelled"].includes(status)) {
      await client.query(
        "UPDATE slots SET current_count=GREATEST(current_count-1,0), is_open=TRUE WHERE id=$1",
        [r.slot_id]
      );
    }
    if (status === "completed") {
      await client.query(
        "UPDATE users SET reputation_score=LEAST(reputation_score+1,100) WHERE id=$1",
        [r.student_id]
      );
    }

    const notifType = status === "accepted" ? "request_accepted" : status === "rejected" ? "request_rejected" : "info";
    await notify(client, r.student_id, notifType, `Your request was ${status}`, `Your request "${r.subject}" has been ${status}.`);

    await client.query("COMMIT");
    res.json({ message: `Request ${status}`, request: rows[0] });
  } catch (err) {
    await client.query("ROLLBACK");
    res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
});

// DELETE / cancel request
router.delete("/:id", async (req, res) => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const reqRow = await client.query("SELECT * FROM requests WHERE id=$1 FOR UPDATE", [req.params.id]);
    if (!reqRow.rows.length) return res.status(404).json({ error: "Request not found" });
    const r = reqRow.rows[0];
    if (r.status !== "pending") return res.status(409).json({ error: "Only pending requests can be cancelled" });

    await client.query("UPDATE requests SET status='cancelled' WHERE id=$1", [req.params.id]);
    await client.query(
      "UPDATE slots SET current_count=GREATEST(current_count-1,0), is_open=TRUE WHERE id=$1",
      [r.slot_id]
    );
    await client.query("COMMIT");
    res.json({ message: "Request cancelled" });
  } catch (err) {
    await client.query("ROLLBACK");
    res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
});

module.exports = router;