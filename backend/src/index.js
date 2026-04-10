require("dotenv").config();
const express = require("express");
const pool = require("./config/db");

const app = express();

// 🔥 REQUIRED to parse JSON body
app.use(express.json());

app.get("/", async (req, res) => {
  const result = await pool.query("SELECT NOW()");
  res.json(result.rows);
});

app.post('/api/users', async (req, res) => {
    const { name, email, role } = req.body;

    try {
        const newUser = await pool.query(
            'INSERT INTO users (name, email, role) VALUES ($1, $2, $3) RETURNING *',
            [name, email, role]
        );

        res.json({
            message: "User created successfully!",
            user: newUser.rows[0]
        });
    } catch (err) {
        console.error(err.message);
        res.status(500).json({ error: "Could not create user." });
    }
});

app.listen(3000, () => {
  console.log("Server running on port 3000");
});
console.log("DB NAME:", process.env.DB_NAME);