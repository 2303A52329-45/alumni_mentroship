console.log("Starting server...");
const express = require("express");
const cors = require("cors");

const app = express();
app.use(cors());
app.use(express.json());

// Import routes
app.use("/dashboard", require("./routes/dashboard"));
app.use("/institutions", require("./routes/institutions"));
app.use("/notifications", require("./routes/notifications"));
app.use("/requests", require("./routes/requests"));
app.use("/reviews", require("./routes/reviews"));
app.use("/slots", require("./routes/slots"));
app.use("/tasks", require("./routes/tasks"));
app.use("/users", require("./routes/users"));

// Test route
app.get("/", (req, res) => {
  res.send("API is running 🚀");
});

// Start server
app.listen(5000, () => {
  console.log("Server running on port 5000");
});