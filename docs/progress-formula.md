# Overall Student Progress Formula

## Mathematical Definition

Let the 5 academic pillars have HOD-configured integer weights summing to `100`:

- $w_{\text{lab}}$ (default `25%`): $\frac{\text{completed lab programs}}{\text{assigned lab programs}} \times 100$
- $w_{\text{assign}}$ (default `25%`): $\frac{\text{submitted/approved assignments}}{\text{total assignments}} \times 100$
- $w_{\text{quiz}}$ (default `20%`): mean percentage across `quiz_attempts`
- $w_{\text{rec}}$ (default `15%`): $\frac{\text{approved lab records/practicals}}{\text{total lab records/practicals}} \times 100$
- $w_{\text{att}}$ (default `15%`): $\frac{\text{present + late\_excused sessions}}{\text{conducted sessions}} \times 100$

To avoid unfairly penalizing students early in a semester before quizzes or records exist, the SQL view `v_student_overall_progress` normalizes over **active components** (those with denominator $> 0$):

$$\text{Overall \%} = \frac{\sum_{i \in \text{Active}} (\text{score}_i \times w_i)}{\sum_{i \in \text{Active}} w_i}$$

When all 5 components have records, $\sum w_i = 100$.

## At-Risk Triggers

A student is flagged `is_at_risk = true` when **any** of the following holds:
1. Active `overall_progress_pct < at_risk_threshold` (default `60%`, configurable per department by HOD).
2. Conducted `attendance_pct < 75%`.
3. `overdue_count >= 2` unsubmitted tasks past deadline.
