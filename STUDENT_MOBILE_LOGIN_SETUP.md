# Student login with mobile number + access code

Students log in at `/students/` with their **mobile number** and the school's **access code (1969)**.
A student can set their own code in the app (Me → My login code). Email login still works for students who signed up with email.
The office can add students who have no email (from the admin pages and, later, from the Driving School Manager software).

## One-time setup (about 10 minutes)

### 1. Back up
Supabase → **Database → Backups** — check there is a recent backup (or download one).

### 2. Run the database script
Supabase → **SQL Editor** → New query → paste all of `student-mobile-login.sql` → **Run**.
You should see: *Student mobile login installed.*
It only adds new tables and functions; nothing existing is changed.

### 3. Add the Edge Function
Supabase → **Edge Functions** → **Deploy a new function** → **Via editor**.
- Name: `student-access`
- Paste all of `supabase/functions/student-access/index.ts`
- Deploy.
- Open the function's **Details / Settings** and turn **Verify JWT** (also called "Enforce JWT verification") **OFF**.
  The function checks admins itself; students are not logged in yet when they use it.

### 4. Try it
Open `https://www.rajudrivingschool.com/students/`, enter a student's mobile number and `1969`.

## Notes
- If several students share a mobile number, the app asks which student is logging in.
- 8 wrong codes for one mobile number lock it for 10 minutes.
- To reset a student's own code: Admin → student → Reset login code (the school code works again).
- To change the school code: run `select public.admin_set_student_default_code('1234');` while logged in as admin,
  or use the admin page once that button is added.
