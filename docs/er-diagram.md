# Entity-Relationship Diagram (Phases 1–10)

```mermaid
erDiagram
    departments ||--o{ batches : "has"
    departments ||--o{ subjects : "offers"
    departments ||--o{ progress_weights : "configures"
    departments ||--o{ calendar_events : "scopes"
    departments ||--o{ resource_library_items : "curates"

    batches ||--o{ enrollments : "enrolls"
    batches ||--o{ subject_allocations : "assigned"
    profiles ||--o{ enrollments : "student"
    profiles ||--o{ subject_allocations : "teaches"
    subjects ||--o{ subject_allocations : "allocated_as"
    subjects ||--o{ question_bank_items : "has"

    subject_allocations ||--o{ assignments : "publishes"
    assignments ||--o{ submissions : "receives"
    submissions ||--o{ submission_status_history : "logs"
    assignments ||--o{ deadline_reminder_logs : "dedupes"

    subject_allocations ||--o{ lab_programs : "defines"
    lab_programs ||--o{ lab_test_cases : "graded_by"
    lab_programs ||--o{ lab_execution_jobs : "executed_in"
    lab_programs ||--o{ lab_program_completions : "tracked_in"

    subject_allocations ||--o{ quizzes : "conducts"
    quizzes ||--o{ quiz_attempts : "scored_in"
    subject_allocations ||--o{ attendance_sessions : "records"
    attendance_sessions ||--o{ attendance_records : "marks"

    subject_allocations ||--o{ academic_documents : "collects"
    academic_documents ||--o{ document_versions : "versions"

    profiles ||--o{ notifications : "receives"
    profiles ||--o{ notification_preferences : "configures"
    notifications ||--o{ email_queue : "queued_as"

    profiles ||--o{ ai_chat_sessions : "opens"
    ai_chat_sessions ||--o{ ai_messages : "contains"
    ai_chat_sessions ||--o{ ai_usage_logs : "meters"

    profiles ||--o{ completion_certificates : "earned"
    profiles ||--o{ student_achievements : "awarded"
    profiles ||--o{ audit_logs : "audited"
```
