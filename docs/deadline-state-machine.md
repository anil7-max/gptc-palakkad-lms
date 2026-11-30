# Deadline & Late Submission State Machine

## Separated State Dimensions

1. **Time-Derived State (`time_status`)** — computed strictly in UTC (`submitted_at` vs `original_deadline_at`):
   * `not_submitted` -> no submission recorded and `now <= original_deadline_at`
   * `on_time` -> `submitted_at <= original_deadline_at` (delay = `0s`)
   * `late` -> `submitted_at > original_deadline_at` (delay >= `1s`)
   * `overdue` -> no submission recorded and `now > original_deadline_at` (set idempotently by `run_deadline_maintenance()`)
2. **Review State (`review_status`)** — controlled by faculty (`teacher`, `hod`, `super_admin`):
   * `none` -> not yet submitted
   * `under_review` -> awaiting or undergoing faculty review
   * `approved` -> accepted (late approval preserves `time_status = 'late'` for reporting)
   * `rejected` -> rejected with mandatory reason
   * `resubmission_required` -> returned for resubmission with mandatory reason

## State Diagram

```mermaid
stateDiagram-v2
    [*] --> not_submitted
    not_submitted --> on_time : "Student submits <= deadline_utc"
    not_submitted --> late_submission : "Student submits > deadline_utc (late allowed)"
    not_submitted --> overdue : "pg_cron: now_utc > deadline_utc"
    overdue --> late_submission : "Student submits > deadline_utc (late allowed)"

    on_time --> under_review : "Faculty opens review"
    late_submission --> under_review : "Faculty opens review"

    on_time --> approved : "Faculty approves"
    late_submission --> approved : "Faculty approves (reason required)"
    under_review --> approved : "Faculty approves (reason required if late)"

    on_time --> rejected : "Faculty rejects (reason required)"
    late_submission --> rejected : "Faculty rejects (reason required)"
    under_review --> rejected : "Faculty rejects (reason required)"

    on_time --> resubmission_required : "Faculty requests resubmission (reason required)"
    late_submission --> resubmission_required : "Faculty requests resubmission (reason required)"
    under_review --> resubmission_required : "Faculty requests resubmission (reason required)"
    rejected --> resubmission_required : "Faculty requests resubmission"

    rejected --> on_time : "Resubmit <= original_deadline"
    rejected --> late_submission : "Resubmit > original_deadline"
    resubmission_required --> on_time : "Resubmit <= original_deadline"
    resubmission_required --> late_submission : "Resubmit > original_deadline"
```

## Transition Table

| From Status | Actor | Condition / Rule | Next Status | Next `time_status` | Next `review_status` |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `not_submitted` | Student | `submitted_at <= original_deadline_at` | `on_time` | `on_time` | `under_review` |
| `not_submitted` / `overdue` | Student | `submitted_at > original_deadline_at` & late allowed | `late_submission` | `late` | `under_review` |
| `not_submitted` | System (`pg_cron`) | `now_utc > original_deadline_at` | `overdue` | `overdue` | `none` |
| `on_time` / `late_submission` | Teacher | Starts evaluation | `under_review` | Preserved | `under_review` |
| `on_time` / `late_submission` / `under_review` | Teacher | Approves (reason mandatory if `late`) | `approved` | Preserved | `approved` |
| `on_time` / `late_submission` / `under_review` | Teacher | Rejects (reason mandatory) | `rejected` | Preserved | `rejected` |
| `on_time` / `late_submission` / `under_review` / `rejected` | Teacher | Requests resubmission (reason mandatory) | `resubmission_required` | Preserved | `resubmission_required` |
| `rejected` / `resubmission_required` | Student | Resubmits (time recomputed vs `original_deadline_at`) | `on_time` / `late_submission` | `on_time` / `late` | `under_review` |
