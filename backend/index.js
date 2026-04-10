require("dotenv").config();
const express = require("express");
const cors    = require("cors");
const pool    = require("./config/db");
const slotsRoutes = require('./routes/slots');
const requestsRoutes = require('./routes/requests');


const app = express();

// ── Middleware ───────────────────────────────────────────────
app.use(cors());
app.use(express.json());

// ── Routes ───────────────────────────────────────────────────
app.use("/api/users",         require("./routes/users"));
app.use("/api/institutions",  require("./routes/institutions"));
app.use("/api/slots",         require("./routes/slots"));
app.use("/api/requests",      require("./routes/requests"));
app.use("/api/tasks",         require("./routes/tasks"));
app.use("/api/reviews",       require("./routes/reviews"));
app.use("/api/notifications", require("./routes/notifications"));
app.use("/api/dashboard",     require("./routes/dashboard"));

app.use('/slots', slotsRoutes);
app.use('/requests', requestsRoutes);

// ── Health check ─────────────────────────────────────────────
app.get("/", async (req, res) => {
  const result = await pool.query("SELECT NOW() AS server_time");
  res.json({ status: "AlumniOS API running 🚀", ...result.rows[0] });
});

// ── Cron: expire stale requests every hour ───────────────────
setInterval(async () => {
  try {
    await pool.query("SELECT expire_stale_requests()");
    console.log("[cron] Expired stale requests");
  } catch (e) {
    console.error("[cron] Error:", e.message);
  }
}, 60 * 60 * 1000);

// ── Start ────────────────────────────────────────────────────
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`AlumniOS API → http://localhost:${PORT}`));