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
      role VARCHAR(30) DEFAULT 'administrador',
      trayecto VARCHAR(50),
      section_id INTEGER REFERENCES sections(id) ON DELETE SET NULL,
      approval_status VARCHAR(30) DEFAULT 'approved',
      mascot_name VARCHAR(40) DEFAULT 'dragon',
      mascot_gender VARCHAR(20) DEFAULT 'masculino',
      last_seen TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS teachers (
      id SERIAL PRIMARY KEY,
      full_name VARCHAR(150) NOT NULL,
      email VARCHAR(150) UNIQUE NOT NULL,
      cedula VARCHAR(40),
      trayecto VARCHAR(50),
      section_id INTEGER REFERENCES sections(id) ON DELETE SET NULL,
      approval_status VARCHAR(30) DEFAULT 'pending',
      mascot_name VARCHAR(40) DEFAULT 'buho',
      mascot_gender VARCHAR(20) DEFAULT 'femenino',
      last_seen TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS students (
      id SERIAL PRIMARY KEY,
      full_name VARCHAR(150) NOT NULL,
      email VARCHAR(150) UNIQUE NOT NULL,
      cedula VARCHAR(40),
      trayecto VARCHAR(50),
      section_id INTEGER REFERENCES sections(id) ON DELETE SET NULL,
      teacher_id INTEGER REFERENCES teachers(id) ON DELETE SET NULL,
      mascot_name VARCHAR(40) DEFAULT 'pinguino',
      mascot_gender VARCHAR(20) DEFAULT 'masculino',
      last_seen TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS user_progress (
      id SERIAL PRIMARY KEY,
      user_id INTEGER UNIQUE REFERENCES students(id) ON DELETE CASCADE,
      completed_steps JSONB DEFAULT '[]'::jsonb,
      progress_percent INTEGER DEFAULT 0,
      current_level INTEGER DEFAULT 1,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS command_logs (
      id SERIAL PRIMARY KEY,
      user_email VARCHAR(150) NOT NULL,
      command TEXT NOT NULL,
      success BOOLEAN DEFAULT TRUE,
      step_completed VARCHAR(120),
      created_at BIGINT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS study_sessions (
      id SERIAL PRIMARY KEY,
      user_email VARCHAR(150) NOT NULL,
      started_at BIGINT NOT NULL,
      ended_at BIGINT,
      command_count INTEGER DEFAULT 0,
      error_count INTEGER DEFAULT 0,
      steps_completed INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS messages (
      id VARCHAR(80) PRIMARY KEY,
      from_email VARCHAR(150) NOT NULL,
      from_name VARCHAR(150) NOT NULL,
      to_email VARCHAR(150) NOT NULL,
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
      target_email VARCHAR(150) NOT NULL,
      related_email VARCHAR(150),
      created_at BIGINT NOT NULL,
      read BOOLEAN DEFAULT FALSE
    );
  `);

  // Asegurar que la FK de user_progress apunte a students(id)
  await pool.query(`
    ALTER TABLE user_progress DROP CONSTRAINT IF EXISTS user_progress_user_id_fkey;
    DELETE FROM user_progress WHERE user_id NOT IN (SELECT id FROM students);
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'user_progress_student_id_fkey'
      ) THEN
        ALTER TABLE user_progress
          ADD CONSTRAINT user_progress_student_id_fkey
          FOREIGN KEY (user_id) REFERENCES students(id) ON DELETE CASCADE;
      END IF;
    END $$;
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

  // Admin raíz en users
  await pool.query(
    `INSERT INTO users (full_name, email, cedula, role, trayecto, section_id, approval_status, mascot_name, mascot_gender)
     VALUES ('Admin Sistema', $1, '11223344', 'administrador', 'Trayecto IV', NULL, 'approved', 'dragon', 'masculino')
     ON CONFLICT (email) DO NOTHING`,
    [ROOT_ADMIN_EMAIL]
  );

  // Blindaje en PostgreSQL para el administrador principal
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

  console.log("Tablas students, teachers, users y user_progress verificadas en Neon.");
}

// ─── HEALTH ────────────────────────────────────────────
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

// ─── LISTADOS SEPARADOS: STUDENTS & TEACHERS ───────────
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
        st.last_seen,
        st.created_at,
        s.name AS section_name,
        t.email AS teacher_email,
        t.full_name AS teacher_name,
        COALESCE(p.progress_percent, 0) AS progress_percent,
        COALESCE(p.current_level, 1) AS current_level,
        COALESCE(p.completed_steps, '[]'::jsonb) AS completed_steps,
        p.updated_at AS progress_updated_at
      FROM students st
      LEFT JOIN sections s ON s.id = st.section_id
      LEFT JOIN teachers t ON t.id = st.teacher_id
      LEFT JOIN user_progress p ON p.user_id = st.id
      ORDER BY st.id DESC
    `);
    res.json({ students: result.rows });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get("/api/teachers", async (_req, res) => {
  try {
    const result = await pool.query(`
      SELECT
        t.*,
        s.name AS section_name,
        s.trayecto AS section_trayecto
      FROM teachers t
      LEFT JOIN sections s ON s.id = t.section_id
      ORDER BY t.id DESC
    `);
    res.json({ teachers: result.rows });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── REGISTRO SEPARADO (students vs teachers) ─────────
app.post("/api/auth/register", async (req, res) => {
  const client = await pool.connect();
  try {
    const {
      full_name,
      email,
      cedula,
      role = "estudiante",
      trayecto,
      section_id = null,
      mascot_name = "pinguino",
      mascot_gender = "masculino",
    } = req.body;

    if (!ALLOWED_ROLES.includes(role)) {
      return res
        .status(400)
        .json({ error: "Solo se permiten los roles 'estudiante' o 'profesor'" });
    }

    const emailNormalized = String(email || "").trim().toLowerCase();
    const cedulaNormalized = String(cedula || "").trim();

    if (!emailNormalized || !full_name) {
      return res.status(400).json({ error: "Nombre y correo son obligatorios" });
    }

    // Verificar duplicados de correo en students, teachers y users
    const emailDup = await client.query(
      `SELECT email FROM students WHERE LOWER(email) = $1
       UNION ALL
       SELECT email FROM teachers WHERE LOWER(email) = $1
       UNION ALL
       SELECT email FROM users WHERE LOWER(email) = $1
       LIMIT 1`,
      [emailNormalized]
    );
    if (emailDup.rows.length > 0) {
      return res.status(409).json({ error: "El correo ya está registrado" });
    }

    if (cedulaNormalized) {
      const cedulaDup = await client.query(
        `SELECT cedula FROM students WHERE cedula = $1
         UNION ALL
         SELECT cedula FROM teachers WHERE cedula = $1
         UNION ALL
         SELECT cedula FROM users WHERE cedula = $1
         LIMIT 1`,
        [cedulaNormalized]
      );
      if (cedulaDup.rows.length > 0) {
        return res.status(409).json({ error: "La cédula ya está registrada" });
      }
    }

    await client.query("BEGIN");

    if (role === "profesor") {
      const tRes = await client.query(
        `INSERT INTO teachers (full_name, email, cedula, trayecto, section_id, approval_status, mascot_name, mascot_gender)
         VALUES ($1, $2, $3, $4, $5, 'pending', $6, $7)
         RETURNING *, 'profesor'::text AS role`,
        [
          full_name,
          emailNormalized,
          cedulaNormalized,
          trayecto,
          section_id,
          mascot_name,
          mascot_gender,
        ]
      );
      await client.query("COMMIT");
      return res.status(201).json({ user: tRes.rows[0] });
    }

    // Si es estudiante: buscar teacher_id de la sección seleccionada (si existe)
    let teacherId = null;
    if (section_id) {
      const secRes = await client.query(
        `SELECT teacher_id FROM sections WHERE id = $1 LIMIT 1`,
        [section_id]
      );
      const candidateTeacherId = secRes.rows[0]?.teacher_id ?? null;
      if (candidateTeacherId) {
        const validTeacher = await client.query(
          `SELECT id FROM teachers WHERE id = $1 LIMIT 1`,
          [candidateTeacherId]
        );
        teacherId = validTeacher.rows[0]?.id ?? null;
      }
    }

    const sRes = await client.query(
      `INSERT INTO students (full_name, email, cedula, trayecto, section_id, teacher_id, mascot_name, mascot_gender)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *, 'estudiante'::text AS role, 'approved'::text AS approval_status`,
      [
        full_name,
        emailNormalized,
        cedulaNormalized,
        trayecto,
        section_id,
        teacherId,
        mascot_name,
        mascot_gender,
      ]
    );

    const student = sRes.rows[0];

    // Crear registro de progreso en la tabla aparte user_progress
    await client.query(
      `INSERT INTO user_progress (user_id, completed_steps, progress_percent, current_level)
       VALUES ($1, '[]'::jsonb, 0, 1)
       ON CONFLICT (user_id) DO NOTHING`,
      [student.id]
    );

    await client.query("COMMIT");
    return res.status(201).json({ user: student });
  } catch (err) {
    await client.query("ROLLBACK");
    return res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
});

// ─── LOGIN (busca en students, teachers y users) ───────
app.post("/api/auth/login", async (req, res) => {
  try {
    const emailNormalized = String(req.body.email || "").trim().toLowerCase();

    // 1. Buscar en students
    const studentRes = await pool.query(
      `UPDATE students
       SET last_seen = CURRENT_TIMESTAMP
       WHERE LOWER(email) = $1
       RETURNING *, 'estudiante'::text AS role, 'approved'::text AS approval_status`,
      [emailNormalized]
    );
    if (studentRes.rows.length > 0) {
      return res.json({ user: studentRes.rows[0] });
    }

    // 2. Buscar en teachers
    const teacherRes = await pool.query(
      `UPDATE teachers
       SET last_seen = CURRENT_TIMESTAMP
       WHERE LOWER(email) = $1
       RETURNING *, 'profesor'::text AS role`,
      [emailNormalized]
    );
    if (teacherRes.rows.length > 0) {
      return res.json({ user: teacherRes.rows[0] });
    }

    // 3. Buscar en users (administrador)
    const adminRes = await pool.query(
      `UPDATE users
       SET last_seen = CURRENT_TIMESTAMP
       WHERE LOWER(email) = $1
       RETURNING *`,
      [emailNormalized]
    );
    if (adminRes.rows.length > 0) {
      return res.json({ user: adminRes.rows[0] });
    }

    return res.status(404).json({ error: "Usuario no encontrado" });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// ─── USUARIOS COMBINADOS PARA PANEL ADMIN ──────────────
app.get("/api/users", async (_req, res) => {
  try {
    const result = await pool.query(`
      SELECT
        st.id,
        st.full_name,
        st.email,
        st.cedula,
        'estudiante'::text AS role,
        st.trayecto,
        st.section_id,
        'approved'::text AS approval_status,
        st.mascot_name,
        st.mascot_gender,
        st.last_seen,
        st.created_at,
        s.name AS section_name,
        s.trayecto AS section_trayecto,
        COALESCE(p.progress_percent, 0) AS progress_percent,
        COALESCE(p.current_level, 1) AS current_level,
        COALESCE(p.completed_steps, '[]'::jsonb) AS completed_steps,
        p.updated_at
      FROM students st
      LEFT JOIN sections s ON s.id = st.section_id
      LEFT JOIN user_progress p ON p.user_id = st.id

      UNION ALL

      SELECT
        t.id,
        t.full_name,
        t.email,
        t.cedula,
        'profesor'::text AS role,
        t.trayecto,
        t.section_id,
        t.approval_status,
        t.mascot_name,
        t.mascot_gender,
        t.last_seen,
        t.created_at,
        s.name AS section_name,
        s.trayecto AS section_trayecto,
        0 AS progress_percent,
        1 AS current_level,
        '[]'::jsonb AS completed_steps,
        t.created_at AS updated_at
      FROM teachers t
      LEFT JOIN sections s ON s.id = t.section_id

      ORDER BY created_at DESC
    `);
    res.json({ users: result.rows });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── APROBACIÓN DE DOCENTES EN TEACHERS ────────────────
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
      `SELECT * FROM teachers WHERE LOWER(email) = $1`,
      [email]
    );
    if (currentRes.rows.length === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Docente no encontrado" });
    }

    const currentTeacher = currentRes.rows[0];
    const nextTrayecto = trayecto ?? currentTeacher.trayecto;
    const nextSectionId =
      section_id !== undefined ? section_id : currentTeacher.section_id;

    const result = await client.query(
      `UPDATE teachers
       SET approval_status = $1, trayecto = $2, section_id = $3
       WHERE id = $4
       RETURNING *, 'profesor'::text AS role`,
      [approval_status, nextTrayecto, nextSectionId, currentTeacher.id]
    );
    const updatedTeacher = result.rows[0];

    if (approval_status === "approved" && updatedTeacher.section_id) {
      await client.query(`UPDATE sections SET teacher_id = $1 WHERE id = $2`, [
        updatedTeacher.id,
        updatedTeacher.section_id,
      ]);
      await client.query(
        `UPDATE students SET teacher_id = $1 WHERE section_id = $2`,
        [updatedTeacher.id, updatedTeacher.section_id]
      );
    } else if (approval_status === "rejected") {
      await client.query(
        `UPDATE sections SET teacher_id = NULL WHERE teacher_id = $1`,
        [updatedTeacher.id]
      );
      await client.query(
        `UPDATE students SET teacher_id = NULL WHERE teacher_id = $1`,
        [updatedTeacher.id]
      );
    }

    await client.query("COMMIT");
    return res.json({ user: updatedTeacher });
  } catch (err) {
    await client.query("ROLLBACK");
    return res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
});

// ─── ELIMINAR USUARIO (de students o teachers) ────────
app.delete("/api/users/:email", async (req, res) => {
  try {
    const email = decodeURIComponent(req.params.email || "").trim().toLowerCase();
    if (email === ROOT_ADMIN_EMAIL) {
      return res.status(403).json({ error: "La cuenta del administrador no puede eliminarse" });
    }

    const delStudent = await pool.query(
      `DELETE FROM students WHERE LOWER(email) = $1 RETURNING id, email`,
      [email]
    );
    if (delStudent.rows.length > 0) {
      return res.json({ deleted: true, user: delStudent.rows[0] });
    }

    const teacherRes = await pool.query(
      `SELECT id FROM teachers WHERE LOWER(email) = $1`,
      [email]
    );
    if (teacherRes.rows.length > 0) {
      const teacherId = teacherRes.rows[0].id;
      await pool.query(`UPDATE sections SET teacher_id = NULL WHERE teacher_id = $1`, [teacherId]);
      await pool.query(`UPDATE students SET teacher_id = NULL WHERE teacher_id = $1`, [teacherId]);
      const delTeacher = await pool.query(
        `DELETE FROM teachers WHERE id = $1 RETURNING id, email`,
        [teacherId]
      );
      return res.json({ deleted: true, user: delTeacher.rows[0] });
    }

    return res.status(404).json({ error: "Usuario no encontrado" });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// ─── PROGRESO EN TABLA APARTE (user_progress -> students) ──
app.get("/api/progress", async (req, res) => {
  try {
    const email =
      typeof req.query.email === "string" ? req.query.email.trim().toLowerCase() : "";

    const baseQuery = `
      SELECT
        st.id AS student_id,
        st.id AS user_id,
        st.full_name,
        st.email,
        st.cedula,
        st.trayecto,
        st.section_id,
        COALESCE(p.current_level, 1) AS current_level,
        COALESCE(p.progress_percent, 0) AS progress_percent,
        COALESCE(p.completed_steps, '[]'::jsonb) AS completed_steps,
        p.updated_at
      FROM students st
      LEFT JOIN user_progress p ON p.user_id = st.id
    `;

    const result = email
      ? await pool.query(`${baseQuery} WHERE LOWER(st.email) = $1 ORDER BY st.full_name ASC`, [email])
      : await pool.query(`${baseQuery} ORDER BY st.full_name ASC`);

    res.json({ progress: result.rows });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/progress", async (req, res) => {
  try {
    const {
      user_id,
      email,
      completed_steps = [],
      progress_percent = 0,
      current_level = 1,
    } = req.body || {};

    let studentId = null;

    // 1. Priorizar búsqueda por correo en students
    if (email) {
      const byEmail = await pool.query(
        `SELECT id FROM students WHERE LOWER(email) = $1 LIMIT 1`,
        [String(email).trim().toLowerCase()]
      );
      if (byEmail.rows.length > 0) {
        studentId = byEmail.rows[0].id;
      }
    }

    // 2. Si no llegó email, validar que user_id exista en students
    if (!studentId && user_id) {
      const byId = await pool.query(
        `SELECT id FROM students WHERE id = $1 LIMIT 1`,
        [Number(user_id)]
      );
      if (byId.rows.length > 0) {
        studentId = byId.rows[0].id;
      }
    }

    if (!studentId) {
      return res.status(404).json({ error: "Estudiante no encontrado en students" });
    }

    const result = await pool.query(
      `INSERT INTO user_progress (user_id, completed_steps, progress_percent, current_level, updated_at)
       VALUES ($1, $2::jsonb, $3, $4, CURRENT_TIMESTAMP)
       ON CONFLICT (user_id) DO UPDATE SET
         completed_steps = EXCLUDED.completed_steps,
         progress_percent = EXCLUDED.progress_percent,
         current_level = EXCLUDED.current_level,
         updated_at = CURRENT_TIMESTAMP
       RETURNING *`,
      [studentId, JSON.stringify(completed_steps), progress_percent, current_level]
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
