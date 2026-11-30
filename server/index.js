import express from "express";
import cors from "cors";
import pg from "pg";

const { Pool } = pg;
const app = express();
const PORT = process.env.PORT || 3001;

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

app.use(
  cors({
    origin: [
      "https://simuladorterminallinux.onrender.com",
      "http://localhost:5173",
    ],
    credentials: true,
  })
);
app.use(express.json());

const ALLOWED_ROLES = ["estudiante", "profesor"];
const ROOT_ADMIN_EMAIL = "admin.upta@gmail.com";

async function initDatabase() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS sections (
      id SERIAL PRIMARY KEY,
      name VARCHAR(100) NOT NULL,
      trayecto VARCHAR(50),
      period VARCHAR(50),
      teacher_id INTEGER,
      is_active BOOLEAN DEFAULT TRUE,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      full_name VARCHAR(150) NOT NULL,
      email VARCHAR(150) UNIQUE NOT NULL,
      cedula VARCHAR(40),
      role VARCHAR(30) DEFAULT 'estudiante',
      trayecto VARCHAR(50),
      section_id INTEGER REFERENCES sections(id) ON DELETE SET NULL,
      approval_status VARCHAR(30) DEFAULT 'approved',
      mascot_name VARCHAR(40) DEFAULT 'Tux',
      mascot_gender VARCHAR(20) DEFAULT 'neutro',
      last_seen TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS user_progress (
      id SERIAL PRIMARY KEY,
      user_id INTEGER UNIQUE REFERENCES users(id) ON DELETE CASCADE,
      completed_steps JSONB DEFAULT '[]'::jsonb,
      progress_percent INTEGER DEFAULT 0,
      current_level INTEGER DEFAULT 1,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS command_logs (
      id SERIAL PRIMARY KEY,
      user_email VARCHAR(150) NOT NULL REFERENCES users(email) ON DELETE CASCADE,
      command TEXT NOT NULL,
      success BOOLEAN DEFAULT TRUE,
      step_completed VARCHAR(120),
      created_at BIGINT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS study_sessions (
      id SERIAL PRIMARY KEY,
      user_email VARCHAR(150) NOT NULL REFERENCES users(email) ON DELETE CASCADE,
      started_at BIGINT NOT NULL,
      ended_at BIGINT,
      command_count INTEGER DEFAULT 0,
      error_count INTEGER DEFAULT 0,
      steps_completed INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS messages (
      id VARCHAR(80) PRIMARY KEY,
      from_email VARCHAR(150) NOT NULL REFERENCES users(email) ON DELETE CASCADE,
      from_name VARCHAR(150) NOT NULL,
      to_email VARCHAR(150) NOT NULL REFERENCES users(email) ON DELETE CASCADE,
      subject VARCHAR(200) NOT NULL,
      body TEXT NOT NULL,
      sent_at BIGINT NOT NULL,
      read BOOLEAN DEFAULT FALSE
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id VARCHAR(80) PRIMARY KEY,
      type VARCHAR(40) NOT NULL,
      title VARCHAR(200) NOT NULL,
      body TEXT NOT NULL,
      target_email VARCHAR(150) NOT NULL REFERENCES users(email) ON DELETE CASCADE,
      related_email VARCHAR(150),
      created_at BIGINT NOT NULL,
      read BOOLEAN DEFAULT FALSE
    );
  `);

  const defaultSections = [
    { name: "Sección 1", trayecto: "Trayecto I" },
    { name: "Sección 2", trayecto: "Trayecto I" },
    { name: "Sección 3", trayecto: "Trayecto I" },
    { name: "Sección 4", trayecto: "Trayecto I" },
    { name: "Sección 1", trayecto: "Trayecto II" },
    { name: "Sección 2", trayecto: "Trayecto II" },
    { name: "Sección 3", trayecto: "Trayecto II" },
    { name: "Sección 4", trayecto: "Trayecto II" },
    { name: "Sección 1", trayecto: "Trayecto III" },
    { name: "Sección 2", trayecto: "Trayecto III" },
    { name: "Sección 3", trayecto: "Trayecto III" },
    { name: "Sección 4", trayecto: "Trayecto III" },
    { name: "Sección 1", trayecto: "Trayecto IV" },
    { name: "Sección 2", trayecto: "Trayecto IV" },
    { name: "Sección 3", trayecto: "Trayecto IV" },
    { name: "Sección 4", trayecto: "Trayecto IV" },
  ];

  for (const sec of defaultSections) {
    const exists = await pool.query(
      "SELECT 1 FROM sections WHERE name = $1 AND trayecto = $2 LIMIT 1",
      [sec.name, sec.trayecto]
    );
    if (exists.rows.length === 0) {
      await pool.query(
        `INSERT INTO sections (name, trayecto, period, is_active)
         VALUES ($1, $2, '2026-II', TRUE)`,
        [sec.name, sec.trayecto]
      );
    }
  }

  const seedAccounts = [
    {
      full_name: "Admin Sistema",
      email: "admin.upta@gmail.com",
      cedula: "11223344",
      role: "administrador",
      trayecto: "Trayecto IV",
      section_name: null,
      approval_status: "approved",
      mascot_name: "dragon",
      mascot_gender: "masculino",
    },
    {
      full_name: "Estudiante Prueba",
      email: "estudiante.upta@gmail.com",
      cedula: "12345678",
      role: "estudiante",
      trayecto: "Trayecto I",
      section_name: "Sección 1",
      approval_status: "approved",
      mascot_name: "pinguino",
      mascot_gender: "masculino",
    },
    {
      full_name: "Docente Prueba",
      email: "profesor.upta@gmail.com",
      cedula: "87654321",
      role: "profesor",
      trayecto: "Trayecto I",
      section_name: "Sección 1",
      approval_status: "approved",
      mascot_name: "buho",
      mascot_gender: "femenino",
    },
  ];

  for (const acc of seedAccounts) {
    let sectionId = null;
    if (acc.section_name) {
      const secRes = await pool.query(
        "SELECT id FROM sections WHERE name = $1 AND trayecto = $2 LIMIT 1",
        [acc.section_name, acc.trayecto]
      );
      sectionId = secRes.rows[0]?.id ?? null;
    }

    const inserted = await pool.query(
      `INSERT INTO users (full_name, email, cedula, role, trayecto, section_id, approval_status, mascot_name, mascot_gender)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (email) DO NOTHING
       RETURNING id`,
      [
        acc.full_name,
        acc.email,
        acc.cedula,
        acc.role,
        acc.trayecto,
        sectionId,
        acc.approval_status,
        acc.mascot_name,
        acc.mascot_gender,
      ]
    );

    if (inserted.rows.length > 0) {
      await pool.query(
        `INSERT INTO user_progress (user_id, completed_steps, progress_percent, current_level)
         VALUES ($1, '[]'::jsonb, 0, 1)
         ON CONFLICT (user_id) DO NOTHING`,
        [inserted.rows[0].id]
      );
    }
  }

  // Blindaje en PostgreSQL: impedir borrar o cambiar rol/correo del administrador principal
  await pool.query(`
    CREATE OR REPLACE FUNCTION protect_root_admin()
    RETURNS TRIGGER AS $$
    BEGIN
      IF TG_OP = 'DELETE' AND LOWER(OLD.email) = '${ROOT_ADMIN_EMAIL}' THEN
        RAISE EXCEPTION 'La cuenta del administrador principal no puede eliminarse.';
      END IF;

      IF TG_OP = 'UPDATE' AND LOWER(OLD.email) = '${ROOT_ADMIN_EMAIL}' THEN
        IF NEW.role <> 'administrador' OR LOWER(NEW.email) <> '${ROOT_ADMIN_EMAIL}' THEN
          RAISE EXCEPTION 'No se puede cambiar el rol ni el correo del administrador principal.';
        END IF;
      END IF;

      RETURN COALESCE(NEW, OLD);
    END;
    $$ LANGUAGE plpgsql;

    DROP TRIGGER IF EXISTS trg_protect_root_admin ON users;

    CREATE TRIGGER trg_protect_root_admin
    BEFORE UPDATE OR DELETE ON users
    FOR EACH ROW
    EXECUTE FUNCTION protect_root_admin();
  `);

  console.log("Todas las tablas del simulador verificadas en Neon PostgreSQL.");
}

async function ensureTeacherRecord(client, user) {
  const teachersTableCheck = await client.query(`
    SELECT EXISTS (
      SELECT 1
      FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = 'teachers'
    ) AS exists
  `);

  if (!teachersTableCheck.rows[0]?.exists) {
    return user.id;
  }

  const colsRes = await client.query(`
    SELECT column_name
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'teachers'
  `);
  const cols = new Set(colsRes.rows.map((r) => r.column_name));

  if (cols.has("email")) {
    const existingByEmail = await client.query(
      `SELECT id FROM teachers WHERE LOWER(email) = LOWER($1) LIMIT 1`,
      [user.email]
    );
    if (existingByEmail.rows.length > 0) {
      return existingByEmail.rows[0].id;
    }
  }

  if (cols.has("user_id")) {
    const existingByUser = await client.query(
      `SELECT id FROM teachers WHERE user_id = $1 LIMIT 1`,
      [user.id]
    );
    if (existingByUser.rows.length > 0) {
      return existingByUser.rows[0].id;
    }
  }

  const insertCols = [];
  const insertVals = [];
  const params = [];

  const addCol = (col, val) => {
    if (cols.has(col)) {
      params.push(val);
      insertCols.push(col);
      insertVals.push(`$${params.length}`);
    }
  };

  addCol("id", user.id);
  addCol("user_id", user.id);
  addCol("full_name", user.full_name);
  addCol("email", user.email);
  addCol("cedula", user.cedula);
  addCol("trayecto", user.trayecto);
  addCol("section_id", user.section_id);

  if (insertCols.length === 0) {
    return user.id;
  }

  const conflictTarget = cols.has("email") ? "(email)" : cols.has("id") ? "(id)" : "";
  const sql = conflictTarget
    ? `INSERT INTO teachers (${insertCols.join(", ")}) VALUES (${insertVals.join(", ")}) ON CONFLICT ${conflictTarget} DO NOTHING RETURNING id`
    : `INSERT INTO teachers (${insertCols.join(", ")}) VALUES (${insertVals.join(", ")}) RETURNING id`;

  const inserted = await client.query(sql, params);
  if (inserted.rows[0]?.id) {
    return inserted.rows[0].id;
  }

  if (cols.has("email")) {
    const refetched = await client.query(
      `SELECT id FROM teachers WHERE LOWER(email) = LOWER($1) LIMIT 1`,
      [user.email]
    );
    if (refetched.rows[0]?.id) return refetched.rows[0].id;
  }

  return user.id;
}

app.get("/api/progress", async (req, res) => {
  try {
    const email =
      typeof req.query.email === "string" ? req.query.email.trim().toLowerCase() : "";

    const baseQuery = `
      SELECT
        u.id AS user_id,
        u.full_name,
        u.email,
        u.cedula,
        u.trayecto,
        u.section_id,
        COALESCE(p.current_level, 1) AS current_level,
        COALESCE(p.progress_percent, 0) AS progress_percent,
        COALESCE(p.completed_steps, '[]'::jsonb) AS completed_steps,
        p.updated_at
      FROM users u
      LEFT JOIN user_progress p ON p.user_id = u.id
      WHERE u.role = 'estudiante'
    `;

    const result = email
      ? await pool.query(`${baseQuery} AND LOWER(u.email) = $1 ORDER BY u.full_name ASC`, [email])
      : await pool.query(`${baseQuery} ORDER BY u.full_name ASC`);

    res.json({ progress: result.rows });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get("/api/students", async (_req, res) => {
  try {
    const result = await pool.query(`
      SELECT
        st.id,
        st.full_name,
        st.email,
        st.cedula,
        st.trayecto,
        st.section_id,
        st.teacher_id,
        st.mascot_name,
        st.mascot_gender,
        s.name AS section_name,
        t.email AS teacher_email
      FROM students st
      LEFT JOIN sections s ON s.id = st.section_id
      LEFT JOIN teachers t ON t.id = st.teacher_id
      ORDER BY st.id DESC
    `);
    res.json({ students: result.rows });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get("/api/health", async (_req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ status: "ok", database: "connected" });
  } catch (err) {
    res.status(500).json({ status: "error", message: err.message });
  }
});

// ─── SECCIONES ─────────────────────────────────────────
app.get("/api/sections", async (req, res) => {
  try {
    const trayecto =
      typeof req.query.trayecto === "string" ? req.query.trayecto.trim() : "";
    const freeOnly = req.query.freeOnly === "true";

    const conditions = ["is_active = TRUE"];
    const params = [];

    if (trayecto) {
      params.push(trayecto);
      conditions.push(`trayecto = $${params.length}`);
    }
    if (freeOnly) {
      conditions.push("teacher_id IS NULL");
    }

    const result = await pool.query(
      `SELECT * FROM sections WHERE ${conditions.join(" AND ")} ORDER BY trayecto ASC, name ASC, id ASC`,
      params
    );
    res.json({ sections: result.rows });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── AUTH Y USUARIOS ───────────────────────────────────
app.post("/api/auth/register", async (req, res) => {
  try {
    const {
      full_name,
      email,
      cedula,
      role = "estudiante",
      trayecto,
      section_id = null,
      mascot_name = "Tux",
      mascot_gender = "neutro",
    } = req.body;

    if (!ALLOWED_ROLES.includes(role)) {
      return res
        .status(400)
        .json({ error: "Solo se permiten los roles 'estudiante' o 'profesor'" });
    }

    const emailNormalized = String(email || "").trim().toLowerCase();
    const cedulaNormalized = String(cedula || "").trim();

    const existing = await pool.query(
      "SELECT id FROM users WHERE LOWER(email) = $1",
      [emailNormalized]
    );
    if (existing.rows.length > 0) {
      return res.status(409).json({ error: "El correo ya está registrado" });
    }

    if (cedulaNormalized) {
      const existingCedula = await pool.query(
        "SELECT id FROM users WHERE cedula = $1 LIMIT 1",
        [cedulaNormalized]
      );
      if (existingCedula.rows.length > 0) {
        return res.status(409).json({ error: "La cédula ya está registrada" });
      }
    }

    const approvalStatus = role === "profesor" ? "pending" : "approved";

    const result = await pool.query(
      `INSERT INTO users (full_name, email, cedula, role, trayecto, section_id, approval_status, mascot_name, mascot_gender)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING *`,
      [
        full_name,
        emailNormalized,
        cedulaNormalized,
        role,
        trayecto,
        section_id,
        approvalStatus,
        mascot_name,
        mascot_gender,
      ]
    );

    const user = result.rows[0];
    await pool.query(
      `INSERT INTO user_progress (user_id, completed_steps, progress_percent, current_level)
       VALUES ($1, '[]'::jsonb, 0, 1)
       ON CONFLICT (user_id) DO NOTHING`,
      [user.id]
    );

    res.status(201).json({ user });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/auth/login", async (req, res) => {
  try {
    const emailNormalized = String(req.body.email || "").trim().toLowerCase();
    const result = await pool.query(
      `UPDATE users SET last_seen = CURRENT_TIMESTAMP WHERE LOWER(email) = $1 RETURNING *`,
      [emailNormalized]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Usuario no encontrado" });
    }
    res.json({ user: result.rows[0] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get("/api/users", async (_req, res) => {
  try {
    const result = await pool.query(`
      SELECT u.*, s.name AS section_name, s.trayecto AS section_trayecto,
             p.progress_percent, p.current_level, p.completed_steps, p.updated_at
      FROM users u
      LEFT JOIN sections s ON s.id = u.section_id
      LEFT JOIN user_progress p ON p.user_id = u.id
      WHERE LOWER(u.email) <> '${ROOT_ADMIN_EMAIL}'
        AND u.role <> 'administrador'
      ORDER BY u.id DESC
    `);
    res.json({ users: result.rows });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.patch("/api/users/:email/role", async (req, res) => {
  try {
    const email = decodeURIComponent(req.params.email || "").trim().toLowerCase();
    const { role } = req.body;

    if (email === ROOT_ADMIN_EMAIL) {
      return res.status(403).json({ error: "El administrador principal no puede cambiar de rol" });
    }

    if (!ALLOWED_ROLES.includes(role)) {
      return res
        .status(400)
        .json({ error: "Solo se permiten los roles 'estudiante' o 'profesor'" });
    }

    const currentRes = await pool.query(
      `SELECT * FROM users WHERE LOWER(email) = $1`,
      [email]
    );
    if (currentRes.rows.length === 0) {
      return res.status(404).json({ error: "Usuario no encontrado" });
    }

    const currentUser = currentRes.rows[0];
    if (currentUser.role === "administrador") {
      return res.status(403).json({ error: "El administrador principal no puede cambiar de rol" });
    }

    if (currentUser.role === "profesor" && role === "estudiante") {
      await pool.query(`UPDATE sections SET teacher_id = NULL WHERE teacher_id = $1`, [
        currentUser.id,
      ]);
    }

    const result = await pool.query(
      `UPDATE users SET role = $1 WHERE id = $2 RETURNING *`,
      [role, currentUser.id]
    );
    res.json({ user: result.rows[0] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.patch("/api/users/:email/approval", async (req, res) => {
  const client = await pool.connect();
  try {
    const email = decodeURIComponent(req.params.email || "").trim().toLowerCase();
    const { approval_status, trayecto, section_id } = req.body || {};

    if (!["approved", "rejected", "pending"].includes(approval_status)) {
      return res.status(400).json({ error: "Estado de aprobación inválido" });
    }

    await client.query("BEGIN");

    const currentRes = await client.query(
      `SELECT * FROM users WHERE LOWER(email) = $1`,
      [email]
    );
    if (currentRes.rows.length === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Usuario no encontrado" });
    }

    const currentUser = currentRes.rows[0];
    const nextTrayecto = trayecto ?? currentUser.trayecto;
    const nextSectionId =
      section_id !== undefined ? section_id : currentUser.section_id;

    const result = await client.query(
      `UPDATE users
       SET approval_status = $1, trayecto = $2, section_id = $3
       WHERE LOWER(email) = $4
       RETURNING *`,
      [approval_status, nextTrayecto, nextSectionId, email]
    );
    const updatedUser = result.rows[0];

    if (updatedUser.role === "profesor") {
      const teacherRefId = await ensureTeacherRecord(client, updatedUser);

      if (approval_status === "approved" && updatedUser.section_id) {
        await client.query(`UPDATE sections SET teacher_id = $1 WHERE id = $2`, [
          teacherRefId,
          updatedUser.section_id,
        ]);
      } else if (approval_status === "rejected") {
        await client.query(
          `UPDATE sections SET teacher_id = NULL WHERE teacher_id = $1 OR teacher_id = $2`,
          [teacherRefId, updatedUser.id]
        );
      }
    }

    await client.query("COMMIT");
    return res.json({ user: updatedUser });
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("Error en PATCH /api/users/:email/approval:", err);
    return res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
});

app.delete("/api/users/:email", async (req, res) => {
  try {
    const email = decodeURIComponent(req.params.email || "").trim().toLowerCase();
    if (email === ROOT_ADMIN_EMAIL) {
      return res.status(403).json({ error: "La cuenta del administrador no puede eliminarse" });
    }

    const existingRes = await pool.query(
      `SELECT id, email, role FROM users WHERE LOWER(email) = $1`,
      [email]
    );
    if (existingRes.rows.length === 0) {
      return res.status(404).json({ error: "Usuario no encontrado" });
    }

    const targetUser = existingRes.rows[0];
    if (targetUser.role === "administrador") {
      return res.status(403).json({ error: "La cuenta del administrador no puede eliminarse" });
    }

    await pool.query(`UPDATE sections SET teacher_id = NULL WHERE teacher_id = $1`, [
      targetUser.id,
    ]);

    const result = await pool.query(
      `DELETE FROM users WHERE id = $1 RETURNING id, email`,
      [targetUser.id]
    );
    res.json({ deleted: true, user: result.rows[0] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── PROGRESO ──────────────────────────────────────────
app.post("/api/progress", async (req, res) => {
  try {
    const {
      user_id,
      completed_steps = [],
      progress_percent = 0,
      current_level = 1,
    } = req.body;

    const result = await pool.query(
      `INSERT INTO user_progress (user_id, completed_steps, progress_percent, current_level, updated_at)
       VALUES ($1, $2::jsonb, $3, $4, CURRENT_TIMESTAMP)
       ON CONFLICT (user_id) DO UPDATE SET
         completed_steps = EXCLUDED.completed_steps,
         progress_percent = EXCLUDED.progress_percent,
         current_level = EXCLUDED.current_level,
         updated_at = CURRENT_TIMESTAMP
       RETURNING *`,
      [user_id, JSON.stringify(completed_steps), progress_percent, current_level]
    );
    res.json({ progress: result.rows[0] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── TELEMETRÍA: COMMAND_LOGS ──────────────────────────
app.get("/api/command-logs", async (req, res) => {
  try {
    const email =
      typeof req.query.email === "string" ? req.query.email.trim().toLowerCase() : "";
    const result = email
      ? await pool.query(
          `SELECT user_email AS email, command, success, step_completed AS "stepCompleted", created_at AS timestamp
           FROM command_logs WHERE LOWER(user_email) = $1 ORDER BY created_at DESC LIMIT 2000`,
          [email]
        )
      : await pool.query(
          `SELECT user_email AS email, command, success, step_completed AS "stepCompleted", created_at AS timestamp
           FROM command_logs ORDER BY created_at DESC LIMIT 2000`
        );
    res.json({ logs: result.rows });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/command-logs", async (req, res) => {
  try {
    const { email, command, success = true, stepCompleted = null, timestamp = Date.now() } = req.body;
    const emailNormalized = String(email || "").trim().toLowerCase();
    await pool.query(
      `INSERT INTO command_logs (user_email, command, success, step_completed, created_at)
       VALUES ($1, $2, $3, $4, $5)`,
      [emailNormalized, command, success, stepCompleted, timestamp]
    );
    res.status(201).json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── SESIONES DE PRÁCTICA: STUDY_SESSIONS ──────────────
app.get("/api/sessions", async (req, res) => {
  try {
    const email =
      typeof req.query.email === "string" ? req.query.email.trim().toLowerCase() : "";
    const result = email
      ? await pool.query(
          `SELECT id, user_email AS email, started_at AS "startedAt", ended_at AS "endedAt",
                  command_count AS "commandCount", error_count AS "errorCount", steps_completed AS "stepsCompleted"
           FROM study_sessions WHERE LOWER(user_email) = $1 ORDER BY started_at DESC LIMIT 500`,
          [email]
        )
      : await pool.query(
          `SELECT id, user_email AS email, started_at AS "startedAt", ended_at AS "endedAt",
                  command_count AS "commandCount", error_count AS "errorCount", steps_completed AS "stepsCompleted"
           FROM study_sessions ORDER BY started_at DESC LIMIT 500`
        );
    res.json({ sessions: result.rows });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/sessions/start", async (req, res) => {
  try {
    const emailNormalized = String(req.body.email || "").trim().toLowerCase();
    const startedAt = req.body.startedAt || Date.now();
    const result = await pool.query(
      `INSERT INTO study_sessions (user_email, started_at) VALUES ($1, $2) RETURNING id`,
      [emailNormalized, startedAt]
    );
    res.status(201).json({ id: result.rows[0].id });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.patch("/api/sessions/current", async (req, res) => {
  try {
    const emailNormalized = String(req.body.email || "").trim().toLowerCase();
    const { commands = 0, errors = 0, steps = 0 } = req.body;
    await pool.query(
      `UPDATE study_sessions
       SET command_count = command_count + $1,
           error_count = error_count + $2,
           steps_completed = steps_completed + $3
       WHERE id = (
         SELECT id FROM study_sessions
         WHERE LOWER(user_email) = $4 AND ended_at IS NULL
         ORDER BY started_at DESC LIMIT 1
       )`,
      [commands, errors, steps, emailNormalized]
    );
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/sessions/end", async (req, res) => {
  try {
    const emailNormalized = String(req.body.email || "").trim().toLowerCase();
    await pool.query(
      `UPDATE study_sessions
       SET ended_at = $1
       WHERE LOWER(user_email) = $2 AND ended_at IS NULL`,
      [Date.now(), emailNormalized]
    );
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── MENSAJERÍA DOCENTE ↔ ESTUDIANTE ───────────────────
app.get("/api/messages", async (req, res) => {
  try {
    const email =
      typeof req.query.email === "string" ? req.query.email.trim().toLowerCase() : "";
    const result = email
      ? await pool.query(
          `SELECT id, from_email AS "fromEmail", from_name AS "fromName", to_email AS "toEmail",
                  subject, body, sent_at AS "sentAt", read
           FROM messages WHERE LOWER(to_email) = $1 OR LOWER(from_email) = $1
           ORDER BY sent_at DESC LIMIT 1000`,
          [email]
        )
      : await pool.query(
          `SELECT id, from_email AS "fromEmail", from_name AS "fromName", to_email AS "toEmail",
                  subject, body, sent_at AS "sentAt", read
           FROM messages ORDER BY sent_at DESC LIMIT 1000`
        );
    res.json({ messages: result.rows });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/messages", async (req, res) => {
  try {
    const { fromEmail, fromName, toEmail, subject, body } = req.body;
    const id = `msg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const sentAt = Date.now();
    const result = await pool.query(
      `INSERT INTO messages (id, from_email, from_name, to_email, subject, body, sent_at, read)
       VALUES ($1, $2, $3, $4, $5, $6, $7, FALSE)
       RETURNING id, from_email AS "fromEmail", from_name AS "fromName", to_email AS "toEmail", subject, body, sent_at AS "sentAt", read`,
      [
        id,
        String(fromEmail || "").trim().toLowerCase(),
        String(fromName || "").trim(),
        String(toEmail || "").trim().toLowerCase(),
        String(subject || "").trim(),
        String(body || "").trim(),
        sentAt,
      ]
    );
    res.status(201).json({ message: result.rows[0] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.patch("/api/messages/read-all", async (req, res) => {
  try {
    const email = String(req.body.email || "").trim().toLowerCase();
    await pool.query(
      `UPDATE messages SET read = TRUE WHERE LOWER(to_email) = $1 AND read = FALSE`,
      [email]
    );
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete("/api/messages/:id", async (req, res) => {
  try {
    await pool.query(`DELETE FROM messages WHERE id = $1`, [req.params.id]);
    res.json({ deleted: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── NOTIFICACIONES DEL SISTEMA ────────────────────────
app.get("/api/notifications", async (req, res) => {
  try {
    const email =
      typeof req.query.email === "string" ? req.query.email.trim().toLowerCase() : "";
    const result = email
      ? await pool.query(
          `SELECT id, type, title, body, target_email AS "targetEmail", related_email AS "relatedEmail",
                  created_at AS "createdAt", read
           FROM notifications WHERE LOWER(target_email) = $1 ORDER BY created_at DESC LIMIT 300`,
          [email]
        )
      : await pool.query(
          `SELECT id, type, title, body, target_email AS "targetEmail", related_email AS "relatedEmail",
                  created_at AS "createdAt", read
           FROM notifications ORDER BY created_at DESC LIMIT 300`
        );
    res.json({ notifications: result.rows });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/notifications", async (req, res) => {
  try {
    const { type, title, body, targetEmail, relatedEmail = null } = req.body;
    const id = `ntf-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const createdAt = Date.now();
    await pool.query(
      `INSERT INTO notifications (id, type, title, body, target_email, related_email, created_at, read)
       VALUES ($1, $2, $3, $4, $5, $6, $7, FALSE)`,
      [
        id,
        type,
        title,
        body,
        String(targetEmail || "").trim().toLowerCase(),
        relatedEmail ? String(relatedEmail).trim().toLowerCase() : null,
        createdAt,
      ]
    );
    res.status(201).json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.patch("/api/notifications/read-all", async (req, res) => {
  try {
    const email = String(req.body.email || "").trim().toLowerCase();
    await pool.query(
      `UPDATE notifications SET read = TRUE WHERE LOWER(target_email) = $1 AND read = FALSE`,
      [email]
    );
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete("/api/notifications/:id", async (req, res) => {
  try {
    await pool.query(`DELETE FROM notifications WHERE id = $1`, [req.params.id]);
    res.json({ deleted: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

initDatabase()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`API corriendo en puerto ${PORT}`);
    });
  })
  .catch((err) => {
    console.error("Error iniciando base de datos:", err);
    process.exit(1);
  });
