# User Guide — GPTC Palakkad Academic Platform

## Student Workflow
- **Dashboard (`/student`)**: View live completion %, pending tasks, approved records, subject progress bars, and upcoming deadlines in IST.
- **Deadlines (`/student/deadlines`)**: Filter tasks by status, submit solutions before the UTC deadline, or resubmit after faculty feedback. View the complete transition history for any task.
- **Progress (`/student/progress`)**: Inspect the HOD-configured formula via the info tooltip, track lab timelines, quiz averages, attendance %, weekly activity, and earned achievements.
- **Digital Labs (`/student/labs`)**: Write C, Python, or Java code, test against sample I/O (**Run Sample**), and submit for automated hidden test evaluation (**Submit & Evaluate**).
- **AI Assistant (`/student/ai`)**: Choose Topic (`C`, `Python`, `Java`, `Data Structures`, `Algorithms`), Mode (`Hint`, `Concept`, `Compiler Error`, `Practice`, `Learning Path`), and Hint Level (`1`–`3`) to get guided explanations without cheating.
- **Academic Records (`/student/records`)**: Upload PDF/PNG/JPEG lab records (max 10 MB), track review status, upload new versions (`v2`, `v3`), and download via signed URLs.
- **Calendar, Notifications, Reports & Resources**: Track auto-synced deadlines in Month/Week/Day views, customize 6 notification categories, export your personal PDF/Excel report, and browse curated resources & practice questions.

## Teacher Workflow
- Publish tasks with immutable UTC deadlines (`allow_late_submission` toggle) and evaluate late/on-time submissions with mandatory reasons.
- Monitor batch progress with automatic **At-Risk** flags, inspect individual students, record quiz scores, and mark attendance sessions.
- Author lab programs with visible & hidden test cases, review submitted code, evaluate uploaded records, manage batch calendar events, broadcast batch announcements, and issue completion certificates.

## HOD & Super Admin Workflow
- Configure department/institution **Overall Progress Weights** (`sum === 100%`) and at-risk thresholds.
- Run **Bulk CSV Enrollment** (Validate & Preview -> Download Error Report CSV -> Commit Valid Rows).
- Upload official Academic Calendar PDFs, trigger overdue/email maintenance jobs, export department/institution PDF & Excel reports, and inspect immutable `audit_logs` & system health telemetry.
