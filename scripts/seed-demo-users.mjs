/**
 * Demo User Seeder for Government Polytechnic College Palakkad
 * Usage:
 *   DEMO_USER_PASSWORD="YourStrongDemoPassword1!" node --env-file=.env.local scripts/seed-demo-users.mjs
 */
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const demoPassword = process.env.DEMO_USER_PASSWORD;

if (!url || !serviceKey) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.");
  process.exit(1);
}
if (!demoPassword || demoPassword.length < 8) {
  console.error("Set DEMO_USER_PASSWORD (min 8 chars) before running this script.");
  process.exit(1);
}

const supabase = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const CT_DEPT_ID = "11111111-1111-4111-8111-111111111101";
const CT_S5_BATCH_ID = "22222222-2222-4222-8222-222222222201";
const CT501_SUBJECT_ID = "33333333-3333-4333-8333-333333333301";

const DEMO_USERS = [
  {
    email: "admin@gptcpalakkad.ac.in",
    full_name: "Dr. Radhakrishnan (Principal)",
    role: "super_admin",
    department_id: null,
    employee_id: "ADM-001",
  },
  {
    email: "hod.ct@gptcpalakkad.ac.in",
    full_name: "Dr. Suresh Babu (HOD CT)",
    role: "hod",
    department_id: CT_DEPT_ID,
    employee_id: "HOD-CT-01",
  },
  {
    email: "meera.ct@gptcpalakkad.ac.in",
    full_name: "Prof. Meera Nair",
    role: "teacher",
    department_id: CT_DEPT_ID,
    employee_id: "FAC-CT-12",
  },
  {
    email: "arjun.ct@gptcpalakkad.ac.in",
    full_name: "Arjun Menon",
    role: "student",
    department_id: CT_DEPT_ID,
    register_number: "2401130001",
  },
];

async function run() {
  const createdIds = {};

  for (const u of DEMO_USERS) {
    const { data: existing } = await supabase
      .from("profiles")
      .select("id")
      .eq("email", u.email)
      .maybeSingle();

    let userId = existing?.id;
    if (!userId) {
      const { data: created, error } = await supabase.auth.admin.createUser({
        email: u.email,
        password: demoPassword,
        email_confirm: true,
      });
      if (error || !created.user) {
        throw new Error(`Failed to create ${u.email}: ${error?.message}`);
      }
      userId = created.user.id;
    }

    await supabase.from("profiles").upsert({
      id: userId,
      email: u.email,
      full_name: u.full_name,
      role: u.role,
      department_id: u.department_id,
      register_number: u.register_number ?? null,
      employee_id: u.employee_id ?? null,
      is_active: true,
    });

    createdIds[u.role] = userId;
    console.log(`Ready: ${u.role} -> ${u.email}`);
  }

  if (createdIds.teacher) {
    await supabase.from("subject_allocations").upsert(
      {
        subject_id: CT501_SUBJECT_ID,
        batch_id: CT_S5_BATCH_ID,
        teacher_id: createdIds.teacher,
      },
      { onConflict: "subject_id,batch_id" }
    );
  }

  if (createdIds.student) {
    await supabase.from("enrollments").upsert(
      {
        student_id: createdIds.student,
        batch_id: CT_S5_BATCH_ID,
      },
      { onConflict: "student_id,batch_id" }
    );
  }

  console.log("Demo users, allocation, and student enrollment seeded successfully.");
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
