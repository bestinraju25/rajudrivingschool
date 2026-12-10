// Supabase Edge Function: student-access
//
// Actions (POST JSON):
//   { action: "login", phone, code, student_id? }
//       → { token_hash }            the app then calls auth.verifyOtp({ type: "magiclink", token_hash })
//       → { choose: [{id, name}] }  several students share this mobile: ask which one, then call again with student_id
//       → { error }
//   { action: "create_student", full_name, phone, ...details }   (admin only: send the admin's login token)
//       → { id }                    a student the office added, with no email of their own
//
// Deploy with "Verify JWT" OFF (the login is used before anyone is logged in); admin actions check the caller here.
// Uses the project's own SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY, which Supabase provides to Edge Functions.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const digits = (v: unknown) => String(v ?? "").replace(/\D/g, "").slice(-10);
const text = (v: unknown, max = 300) => String(v ?? "").trim().slice(0, max);

async function login(body: Record<string, unknown>) {
  const { data, error } = await admin.rpc("student_code_check", {
    p_phone: digits(body.phone), p_code: text(body.code, 10), p_student_id: body.student_id ? text(body.student_id, 40) : null,
  });
  if (error) return reply({ error: "Login is not available right now. Please try again." }, 500);
  if (data?.error || data?.choose) return reply(data);
  const { data: user, error: userError } = await admin.auth.admin.getUserById(data.student_id);
  if (userError || !user?.user?.email) return reply({ error: "This student's login is not set up. Please contact the office." });
  const { data: link, error: linkError } = await admin.auth.admin.generateLink({ type: "magiclink", email: user.user.email });
  if (linkError || !link?.properties?.hashed_token) return reply({ error: "Could not log you in. Please try again." }, 500);
  return reply({ token_hash: link.properties.hashed_token, own_code: data.own_code === true });
}

async function isAdmin(req: Request) {
  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) return false;
  const { data } = await admin.auth.getUser(token);
  if (!data?.user) return false;
  const { data: row } = await admin.from("admin_users").select("id").eq("id", data.user.id).eq("active", true).maybeSingle();
  return !!row;
}

async function createStudent(req: Request, body: Record<string, unknown>) {
  if (!(await isAdmin(req))) return reply({ error: "Admin access required." }, 403);
  const full_name = text(body.full_name, 120), phone = digits(body.phone);
  if (full_name.length < 2) return reply({ error: "Enter the student's name." });
  if (phone.length !== 10) return reply({ error: "Enter a 10-digit mobile number." });
  // The office-added student gets a private placeholder email; they log in with mobile + code instead.
  const email = text(body.email, 200) || `${phone}.${crypto.randomUUID().slice(0, 8)}@students.rajudrivingschool.com`;
  const meta: Record<string, string | boolean> = { full_name, phone, added_by_office: true };
  // Only filled-in details are sent: the database refuses empty values for some fields (for example "applying for").
  for (const [key, max] of [["date_of_birth", 10], ["blood_group", 5], ["address", 500], ["pincode", 6], ["applying_for", 60]] as const) {
    const v = text(body[key], max);
    if (v) meta[key] = v;
  }
  const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: true, user_metadata: meta });
  if (error || !data?.user) return reply({ error: error?.message?.includes("already") ? "That email already has an account." : "Could not add the student." });
  // The sign-up trigger creates the profile from the details above; this makes sure it exists either way.
  await admin.from("student_profiles").upsert({ id: data.user.id, full_name, phone, email: text(body.email, 200) || null,
    date_of_birth: meta.date_of_birth || null, blood_group: meta.blood_group || null, address: meta.address || null,
    pincode: meta.pincode || null, applying_for: meta.applying_for || null, updated_at: new Date().toISOString() });
  return reply({ id: data.user.id });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply({ error: "Use POST." }, 405);
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return reply({ error: "Bad request." }, 400); }
  try {
    if (body.action === "login") return await login(body);
    if (body.action === "create_student") return await createStudent(req, body);
    return reply({ error: "Unknown action." }, 400);
  } catch (_e) {
    return reply({ error: "Something went wrong. Please try again." }, 500);
  }
});
