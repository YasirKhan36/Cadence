-- Cadence queries (MySQL 8+). Run schema.sql first.
USE cadence;

-- Example filters use user 1, session 1, and November 2026. Adjust to match seed.sql.
-- Backend calls should use bound parameters and the signed-in user ID.

-- 2.1: Next unfinished session, starting from today.
-- Sessions without a start time appear after timed sessions on the same day.
SELECT
    s.`SessionNumber`,
    s.`Date`,
    s.`Start_Time`,
    s.`End_Time`,
    wc.`Calendar_Color`
FROM `WORKOUT_SESSION` AS s
JOIN `WORKOUT_CONTAINER` AS wc ON wc.`ContainerID` = s.`ContainerID`
WHERE s.`UserID` = 1
  AND s.`Is_Completed` = FALSE
  AND s.`Date` >= CURRENT_DATE()
ORDER BY s.`Date`, s.`Start_Time` IS NULL, s.`Start_Time`, s.`SessionNumber`
LIMIT 1;

-- 2.2: Latest community posts, excluding deleted posts.
SELECT
    p.`UserID` AS `PostOwnerUserID`,
    p.`PostNumber`,
    u.`Username`,
    p.`Body`,
    p.`CreatedAt`
FROM `SOCIAL_POST` AS p
JOIN `USER` AS u ON u.`UserID` = p.`UserID`
WHERE p.`DeletedAt` IS NULL
ORDER BY p.`CreatedAt` DESC, p.`UserID` DESC, p.`PostNumber` DESC
LIMIT 20;

-- 4.1: Calendar sessions for the selected date range.
SELECT
    s.`SessionNumber`,
    s.`Date`,
    s.`Start_Time`,
    s.`End_Time`,
    s.`Is_Completed`,
    wc.`Calendar_Color`,
    tp.`Name` AS `TrainingPeriodName`
FROM `WORKOUT_SESSION` AS s
JOIN `WORKOUT_CONTAINER` AS wc ON wc.`ContainerID` = s.`ContainerID`
LEFT JOIN `TRAINING_PERIOD` AS tp
    ON tp.`UserID` = s.`PeriodOwnerUserID`
   AND tp.`PeriodNumber` = s.`PeriodNumber`
WHERE s.`UserID` = 1
  AND s.`Date` >= '2026-11-01'
  AND s.`Date` < '2026-12-01'
ORDER BY s.`Date`, s.`Start_Time` IS NULL, s.`Start_Time`, s.`SessionNumber`;

-- 4.5: Session plan, with direct workouts followed by linked templates.
-- Keep repeated workouts from separate sources, including archived templates.
-- Strength workouts have one row per planned set; cardio set fields are NULL.
WITH session_workouts AS (
    SELECT
        c.`WorkoutID`,
        c.`WorkoutOrder`,
        0 AS `TemplateOrder`,
        NULL AS `TemplateNumber`
    FROM `WORKOUT_SESSION` AS s
    JOIN `CONTAINS` AS c ON c.`ContainerID` = s.`ContainerID`
    WHERE s.`UserID` = 1
      AND s.`SessionNumber` = 1

    UNION ALL

    SELECT
        c.`WorkoutID`,
        c.`WorkoutOrder`,
        ut.`TemplateOrder`,
        t.`TemplateNumber`
    FROM `USES` AS ut
    JOIN `WORKOUT_TEMPLATE` AS t
        ON t.`UserID` = ut.`TemplateOwnerUserID`
       AND t.`TemplateNumber` = ut.`TemplateNumber`
    JOIN `CONTAINS` AS c ON c.`ContainerID` = t.`ContainerID`
    WHERE ut.`SessionOwnerUserID` = 1
      AND ut.`SessionNumber` = 1
)
SELECT
    sw.`TemplateNumber`,
    sw.`TemplateOrder`,
    sw.`WorkoutOrder`,
    w.`WorkoutID`,
    w.`Name` AS `WorkoutName`,
    w.`Description`,
    ce.`Name` AS `CardioExerciseName`,
    cw.`Type` AS `CardioType`,
    cw.`TargetDuration`,
    se.`Name` AS `StrengthExerciseName`,
    ps.`SetNumber`,
    ps.`TargetReps`,
    ps.`TargetWeight`
FROM session_workouts AS sw
JOIN `WORKOUT` AS w ON w.`WorkoutID` = sw.`WorkoutID`
LEFT JOIN `CARDIO_WORKOUT` AS cw ON cw.`WorkoutID` = w.`WorkoutID`
LEFT JOIN `EXERCISE` AS ce ON ce.`ExerciseID` = cw.`ExerciseID`
LEFT JOIN `STRENGTH_WORKOUT` AS stw ON stw.`WorkoutID` = w.`WorkoutID`
LEFT JOIN `EXERCISE` AS se ON se.`ExerciseID` = stw.`ExerciseID`
LEFT JOIN `PLANNED_SET` AS ps ON ps.`WorkoutID` = stw.`WorkoutID`
WHERE w.`UserID` = 1
ORDER BY sw.`TemplateOrder`, sw.`WorkoutOrder`, ps.`SetNumber`;
